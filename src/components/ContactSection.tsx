import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  MapPin,
  Clock,
  Phone,
  Send,
  LogIn,
  LogOut,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { BikeModel } from '../data/bikes';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  SHOWROOM_ADMIN_EMAIL,
} from '../firebase';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

type InquiryType =
  | 'Private Showroom Viewing'
  | 'Track Allocation & Logistics'
  | 'Bespoke Livery & Carbon Spec'
  | 'Trade-In Valuation';

type InquiryStatus = 'new' | 'scheduled' | 'completed';

interface SavedInquiry {
  id: string;
  referenceId: string;
  userId: string;
  name: string;
  email: string;
  bikeId: string;
  modelName: string;
  inquiryType: InquiryType;
  message: string;
  status: InquiryStatus;
  createdAtMs: number;
}

interface ContactSectionProps {
  bikes: BikeModel[];
  selectedBikeId: string;
}

function generateReferenceId(): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += REF_ALPHABET[Math.floor(Math.random() * REF_ALPHABET.length)];
  }
  return `BNL-${code}`;
}

export function ContactSection({ bikes, selectedBikeId }: ContactSectionProps) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [bikeId, setBikeId] = useState(selectedBikeId);
  const [inquiryType, setInquiryType] = useState<InquiryType>('Private Showroom Viewing');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    referenceId: string;
    model: string;
  } | null>(null);

  const [inquiries, setInquiries] = useState<SavedInquiry[]>([]);
  const [loadingInquiries, setLoadingInquiries] = useState(false);

  const isAdmin = Boolean(
    user && user.emailVerified && user.email === SHOWROOM_ADMIN_EMAIL
  );

  // Sync inquiry model dropdown whenever the user switches bikes on stage
  useEffect(() => {
    setBikeId(selectedBikeId);
  }, [selectedBikeId]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        setName((prev) => prev || currentUser.displayName || '');
        setEmail((prev) => prev || currentUser.email || '');
      }
    });
    return unsubscribe;
  }, []);

  const loadInquiries = useCallback(async () => {
    if (!authReady || !user) {
      setInquiries([]);
      return;
    }
    setLoadingInquiries(true);
    try {
      const colRef = collection(db, 'inquiries');
      const q =
        user.emailVerified && user.email === SHOWROOM_ADMIN_EMAIL
          ? query(colRef, orderBy('createdAt', 'desc'), limit(25))
          : query(colRef, where('userId', '==', user.uid), limit(25));
      const snap = await getDocs(q);
      const rows: SavedInquiry[] = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt;
        const createdAtMs =
          ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
        return {
          id: d.id,
          referenceId: String(data.referenceId || d.id),
          userId: String(data.userId || ''),
          name: String(data.name || ''),
          email: String(data.email || ''),
          bikeId: String(data.bikeId || ''),
          modelName: String(data.modelName || ''),
          inquiryType: (data.inquiryType as InquiryType) || 'Private Showroom Viewing',
          message: String(data.message || ''),
          status: (data.status as InquiryStatus) || 'new',
          createdAtMs,
        };
      });
      rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
      setInquiries(rows);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'inquiries');
    } finally {
      setLoadingInquiries(false);
    }
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user) {
      setInquiries([]);
      return;
    }
    loadInquiries().catch((err) => {
      setError(
        err instanceof Error ? 'Unable to load saved inquiries right now.' : 'Error loading inquiries.'
      );
    });
  }, [authReady, user, loadInquiries]);

  const handleSignIn = async () => {
    setError(null);
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setError(null);
    try {
      await signOut(auth);
      setInquiries([]);
    } catch {
      setError('Could not sign out right now.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMsg = message.trim();

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      setError('Please enter your full name (2 to 120 characters).');
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail) || trimmedEmail.length > 180) {
      setError('Please enter a valid email address.');
      return;
    }
    if (trimmedMsg.length > 1500) {
      setError('Please keep your notes under 1,500 characters.');
      return;
    }

    if (!user) {
      setError('Please sign in with Google above to save and track your inquiry.');
      return;
    }
    if (!user.emailVerified) {
      setError('Your Google account email must be verified before submitting an inquiry.');
      return;
    }

    const bike = bikes.find((b) => b.id === bikeId);
    const modelName = (bike ? bike.name : 'General Showroom Collection').slice(0, 120);
    const safeBikeId = (bike ? bike.id : 'general').toLowerCase().replace(/[^a-z0-9-]/g, '');
    const referenceId = generateReferenceId();
    const docId = `inq-${Date.now()}-${referenceId.toLowerCase()}`;

    setSubmitting(true);
    try {
      await setDoc(doc(db, 'inquiries', docId), {
        referenceId,
        userId: user.uid,
        name: trimmedName,
        email: trimmedEmail,
        bikeId: safeBikeId,
        modelName,
        inquiryType,
        message: trimmedMsg,
        status: 'new',
        createdAt: serverTimestamp(),
      });

      setConfirmation({
        referenceId,
        model: modelName,
      });
      setMessage('');
      await loadInquiries();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `inquiries/${docId}`);
      } catch (wrapped) {
        setError(
          wrapped instanceof Error
            ? 'Could not save your inquiry. Please check your connection and try again.'
            : 'Unable to submit inquiry.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdvanceStatus = async (inq: SavedInquiry, nextStatus: InquiryStatus) => {
    if (!isAdmin || inq.status === 'completed') return;
    setError(null);
    try {
      await updateDoc(doc(db, 'inquiries', inq.id), { status: nextStatus });
      setInquiries((prev) =>
        prev.map((row) => (row.id === inq.id ? { ...row, status: nextStatus } : row))
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `inquiries/${inq.id}`);
      } catch {
        setError('Could not update inquiry status.');
      }
    }
  };

  const handleDeleteInquiry = async (inq: SavedInquiry) => {
    setError(null);
    try {
      await deleteDoc(doc(db, 'inquiries', inq.id));
      setInquiries((prev) => prev.filter((row) => row.id !== inq.id));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `inquiries/${inq.id}`);
      } catch {
        setError('Could not delete inquiry.');
      }
    }
  };

  return (
    <section id="contact" className="py-16 border-t border-zinc-900 bg-[#07090d]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Showroom Info */}
          <div className="lg:col-span-5 space-y-6">
            <div>
              <p className="text-xs font-medium tracking-wider text-[#39FF14] uppercase">
                Bespoke Acquisition
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1">
                Private Showroom Concierge
              </h2>
              <p className="mt-3 text-sm text-zinc-400 leading-relaxed">
                Arrange an after-hours carbon atelier viewing, track-day homologation briefing, or
                allocation inquiry for limited-production motorcycles. Sign in with Google so every
                request is saved to your account.
              </p>
            </div>

            <div className="space-y-4 pt-2 border-t border-zinc-800/80 text-sm">
              <div className="flex items-start gap-3">
                <MapPin className="h-4 w-4 text-[#39FF14] mt-1 shrink-0" />
                <div>
                  <div className="font-medium text-zinc-100">BNL Carbon Atelier</div>
                  <div className="text-xs text-zinc-400">
                    740 Motorsport Boulevard, Suite 01 · Private Vault
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock className="h-4 w-4 text-[#39FF14] mt-1 shrink-0" />
                <div>
                  <div className="font-medium text-zinc-100">Atelier Hours</div>
                  <div className="text-xs text-zinc-400">
                    Mon – Sat: 10:00 – 20:00 · Sunday by Private Appointment
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Phone className="h-4 w-4 text-[#39FF14] mt-1 shrink-0" />
                <div>
                  <div className="font-medium text-zinc-100">Concierge Desk</div>
                  <div className="text-xs text-zinc-400 font-mono-tabular">
                    concierge@bnl-showroom.com · +1 (800) 555-0194
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Form & Saved Inquiries */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl border border-zinc-800 bg-[#0b0d12] p-6 sm:p-8">
              {/* Account Bar */}
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800/80">
                {user ? (
                  <>
                    <div className="text-xs text-zinc-300">
                      Signed in as{' '}
                      <span className="font-semibold text-white">
                        {user.displayName || user.email}
                      </span>
                      {isAdmin && (
                        <span className="ml-2 rounded-md border border-[#39FF14]/40 bg-[#39FF14]/10 px-2 py-0.5 text-[10px] font-semibold text-[#39FF14]">
                          Showroom Admin
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#39FF14] transition-colors"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </>
                ) : (
                  <>
                    <div className="text-xs text-zinc-400">
                      Sign in with Google to save inquiries and track appointment status.
                    </div>
                    <button
                      type="button"
                      disabled={!authReady || authBusy}
                      onClick={handleSignIn}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#39FF14] px-3.5 py-2 text-xs font-semibold text-black hover:bg-[#4dff2b] disabled:opacity-50 transition-colors"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      {authBusy ? 'Signing In…' : 'Sign in with Google'}
                    </button>
                  </>
                )}
              </div>

              {confirmation ? (
                <div className="py-8 text-center space-y-3">
                  <CheckCircle2 className="h-10 w-10 text-[#39FF14] mx-auto" />
                  <h3 className="font-display text-2xl font-bold text-white">
                    Concierge Request Saved
                  </h3>
                  <p className="text-sm text-zinc-300 max-w-md mx-auto">
                    Reference{' '}
                    <span className="font-mono-tabular font-semibold text-[#39FF14]">
                      {confirmation.referenceId}
                    </span>{' '}
                    for <span className="text-white">{confirmation.model}</span> has been saved to
                    your inquiry log.
                  </p>
                  <button
                    type="button"
                    onClick={() => setConfirmation(null)}
                    className="mt-4 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-200 hover:border-[#39FF14] transition-colors"
                  >
                    Send Another Inquiry
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="contact-name"
                        className="block text-xs font-medium text-zinc-300 mb-1.5"
                      >
                        Full Name
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Alex Mercer"
                        className="w-full rounded-xl border border-zinc-800 bg-[#07090d] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#39FF14] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="contact-email"
                        className="block text-xs font-medium text-zinc-300 mb-1.5"
                      >
                        Email Address
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        maxLength={180}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="alex@domain.com"
                        className="w-full rounded-xl border border-zinc-800 bg-[#07090d] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#39FF14] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="contact-model"
                        className="block text-xs font-medium text-zinc-300 mb-1.5"
                      >
                        Motorcycle of Interest
                      </label>
                      <select
                        id="contact-model"
                        value={bikeId}
                        onChange={(e) => setBikeId(e.target.value)}
                        className="w-full rounded-xl border border-zinc-800 bg-[#07090d] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[#39FF14] focus:outline-none"
                      >
                        {bikes.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.priceFormatted})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="contact-type"
                        className="block text-xs font-medium text-zinc-300 mb-1.5"
                      >
                        Inquiry Type
                      </label>
                      <select
                        id="contact-type"
                        value={inquiryType}
                        onChange={(e) => setInquiryType(e.target.value as InquiryType)}
                        className="w-full rounded-xl border border-zinc-800 bg-[#07090d] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[#39FF14] focus:outline-none"
                      >
                        <option value="Private Showroom Viewing">Private Showroom Viewing</option>
                        <option value="Track Allocation & Logistics">
                          Track Allocation &amp; Logistics
                        </option>
                        <option value="Bespoke Livery & Carbon Spec">
                          Bespoke Livery &amp; Carbon Spec
                        </option>
                        <option value="Trade-In Valuation">Trade-In Valuation</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="contact-msg"
                      className="block text-xs font-medium text-zinc-300 mb-1.5"
                    >
                      Notes or Preferred Schedule
                    </label>
                    <textarea
                      id="contact-msg"
                      rows={3}
                      maxLength={1500}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Share preferred appointment dates, track delivery needs, or questions…"
                      className="w-full rounded-xl border border-zinc-800 bg-[#07090d] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#39FF14] focus:outline-none"
                    />
                  </div>

                  {error && <p className="text-xs text-red-400">{error}</p>}

                  <button
                    type="submit"
                    disabled={submitting || !user}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#39FF14] px-6 py-3 text-xs font-semibold text-black hover:bg-[#4dff2b] disabled:opacity-50 transition-colors"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {submitting
                      ? 'Saving Request…'
                      : user
                      ? 'Request Private Appointment'
                      : 'Sign in with Google to Submit'}
                  </button>
                </form>
              )}
            </div>

            {/* Saved Inquiries Log */}
            {user && (
              <div className="rounded-2xl border border-zinc-800 bg-[#0b0d12] p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-semibold text-white">
                    {isAdmin ? 'All Client Inquiries' : 'Your Saved Inquiries'} ({inquiries.length})
                  </h3>
                  <button
                    type="button"
                    disabled={loadingInquiries}
                    onClick={() => loadInquiries().catch(() => {})}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:border-[#39FF14]/60 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${loadingInquiries ? 'animate-spin' : ''}`}
                    />
                    Refresh
                  </button>
                </div>

                {inquiries.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    {loadingInquiries
                      ? 'Loading saved inquiries…'
                      : 'No inquiries submitted yet.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {inquiries.map((inq) => (
                      <div
                        key={inq.id}
                        className="rounded-xl border border-zinc-800/90 bg-[#07090d] p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono-tabular font-semibold text-[#39FF14]">
                              {inq.referenceId}
                            </span>
                            <span className="font-semibold text-white">{inq.modelName}</span>
                            <span className="text-zinc-500">· {inq.inquiryType}</span>
                          </div>
                          {isAdmin && (
                            <div className="text-[11px] text-zinc-400">
                              {inq.name} ({inq.email})
                            </div>
                          )}
                          {inq.message && (
                            <p className="text-xs text-zinc-300 break-words">{inq.message}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                              inq.status === 'completed'
                                ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                                : inq.status === 'scheduled'
                                ? 'border-amber-500/40 bg-amber-950/50 text-amber-300'
                                : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                            }`}
                          >
                            {inq.status}
                          </span>

                          {isAdmin && inq.status === 'new' && (
                            <button
                              type="button"
                              onClick={() => handleAdvanceStatus(inq, 'scheduled')}
                              className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:border-[#39FF14] transition-colors"
                            >
                              Schedule
                            </button>
                          )}
                          {isAdmin && inq.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => handleAdvanceStatus(inq, 'completed')}
                              className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:border-emerald-400 transition-colors"
                            >
                              Complete
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteInquiry(inq)}
                            aria-label={`Delete inquiry ${inq.referenceId}`}
                            className="p-1 text-zinc-500 hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
