import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
    subscribeToProviderBookings,
    updateBookingStatus,
    subscribeToProviderProfile,
    updateProviderAvailability,
    createNotification
} from '../firebase/firestoreService';
import { SERVICE_CATEGORIES, STATUS_STYLES, formatBookingStatus, formatCurrency } from '../utils/helpers';
import PageTransition from '../components/PageTransition';
import LoadingSpinner from '../components/LoadingSpinner';
import Footer from '../components/Footer';
import ProviderAvatar from '../components/ProviderAvatar';
import PortfolioModal from '../components/PortfolioModal';
import ProfilePhotoModal from '../components/ProfilePhotoModal';
import {
    CheckCircle2, MapPin, ShieldCheck,
    ToggleLeft, ToggleRight, User, Image as ImageIcon,
    Camera, AlertTriangle, AlertCircle
} from 'lucide-react';
import toast from 'react-hot-toast';

const ProviderDashboard = () => {
    const { currentUser } = useAuth();
    const [bookings, setBookings] = useState([]);
    const [provider, setProvider] = useState(null);
    const [filter, setFilter] = useState('all');
    const [loading, setLoading] = useState(true);
    const [portfolioModalOpen, setPortfolioModalOpen] = useState(false);
    const [photoModalOpen, setPhotoModalOpen] = useState(false);
    const [updatingBookingId, setUpdatingBookingId] = useState(null);

    useEffect(() => {
        if (!currentUser) return;

        const unsubscribeProfile = subscribeToProviderProfile(
            currentUser.uid,
            (profile) => {
                setProvider(profile || { name: 'Service Partner', available: false, category: 'plumber' });
            },
            (err) => console.error('Error subscribing to provider profile:', err)
        );

        const unsubscribe = subscribeToProviderBookings(
            currentUser.uid,
            (bks) => {
                setBookings(bks || []);
                setLoading(false);
            },
            (err) => {
                console.error('Error subscribing to provider bookings:', err);
                toast.error('Failed to connect to realtime job updates');
                setLoading(false);
            }
        );

        return () => {
            unsubscribeProfile();
            unsubscribe();
        };
    }, [currentUser]);

    const sendBookingNotification = async (booking, newStatus) => {
        if (!booking?.userId) return;
        try {
            let title = 'Booking Update';
            let message = `${provider?.name || 'Service Partner'} updated your booking status to ${formatBookingStatus(newStatus)}.`;
            let type = 'booking_created';

            if (newStatus === 'accepted') {
                type = 'booking_accepted';
                title = 'Booking Accepted 🎉';
                message = `${provider?.name || 'Service Partner'} accepted your ${booking.category || 'service'} booking request.`;
            } else if (newStatus === 'rejected') {
                type = 'booking_rejected';
                title = 'Booking Update ℹ️';
                message = `${provider?.name || 'Service Partner'} was unable to accept your booking request.`;
            } else if (newStatus === 'completed') {
                type = 'booking_completed';
                title = 'Service Completed ✅';
                message = `${provider?.name || 'Service Partner'} marked your ${booking.category || 'service'} as completed.`;
            }

            const notifRes = await createNotification({
                recipientId: booking.userId,
                type,
                title,
                message,
                bookingId: booking.id,
                providerId: currentUser.uid,
                customerId: booking.userId
            });
            if (!notifRes?.success) {
                console.warn('[ProviderDashboard] Customer notification could not be delivered:', notifRes?.error);
            }
        } catch (nErr) {
            console.error('Non-blocking customer notification error:', nErr);
        }
    };

    const handleStatusUpdate = async (bookingId, newStatus) => {
        const booking = bookings.find(b => b.id === bookingId);
        if (!booking) return;

        setUpdatingBookingId(bookingId);
        try {
            await updateBookingStatus(bookingId, newStatus);
            toast.success(`Booking ${formatBookingStatus(newStatus)}!`);
            await sendBookingNotification(booking, newStatus);
        } catch (err) {
            console.error('Failed to update job status:', err);
            toast.error('Failed to update job status');
        } finally {
            setUpdatingBookingId(null);
        }
    };

    const handleToggleAvailability = async () => {
        if (!provider || !currentUser) return;
        try {
            const newValue = !provider.available;
            await updateProviderAvailability(currentUser.uid, newValue);
            setProvider(prev => ({ ...prev, available: newValue }));
            toast.success(newValue ? 'You are now marked AVAILABLE' : 'You are marked OFF-DUTY');
        } catch {
            toast.error('Failed to toggle duty state');
        }
    };

    const ACTIVE_ACCEPTED_STATUSES = ['accepted', 'on_the_way', 'arrived', 'in_progress'];
    const filteredBookings =
        filter === 'all'
            ? bookings
            : filter === 'accepted'
                ? bookings.filter(b => ACTIVE_ACCEPTED_STATUSES.includes(b.status))
                : bookings.filter(b => b.status === filter);
    const catInfo = SERVICE_CATEGORIES.find(c => c.id === provider?.category);

    return (
        <PageTransition>
            <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col bg-surface font-body-md text-on-surface">
                {/* PARTNER HEADER */}
                <section className="bg-surface-container-low border-b border-outline-variant/30 py-6 sm:py-8 w-full">
                    <div className="max-w-container-max mx-auto px-4 sm:px-8 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 w-full min-w-0">
                        <div className="flex items-center gap-3.5 w-full lg:w-auto min-w-0">
                            <div
                                className="relative group shrink-0 cursor-pointer"
                                onClick={() => setPhotoModalOpen(true)}
                                title="Click to edit profile photo"
                            >
                                <ProviderAvatar
                                    name={provider?.name || 'Service Partner'}
                                    gender={provider?.gender}
                                    category={provider?.category}
                                    photoURL={provider?.photoURL || provider?.image}
                                    size="md"
                                    showCategoryBadge
                                />
                                <div className="absolute inset-0 bg-black/40 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white shadow-xs">
                                    <Camera className="w-4 h-4" />
                                </div>
                            </div>
                            <div className="space-y-0.5 min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-extrabold text-primary uppercase tracking-widest">Partner Workstation</span>
                                    {provider?.status === 'suspended' ? (
                                        <span className="bg-red-100 text-red-700 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 border border-red-200">
                                            <AlertTriangle className="w-3 h-3 text-red-600" /> Account Suspended
                                        </span>
                                    ) : provider?.status === 'deactivated' ? (
                                        <span className="bg-gray-100 text-gray-700 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 border border-gray-300">
                                            Deactivated
                                        </span>
                                    ) : (provider?.verified !== false && provider?.verificationStatus !== 'rejected') ? (
                                        <span className="bg-secondary-container/40 text-secondary text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                                            <ShieldCheck className="w-3 h-3" /> Verified Partner
                                        </span>
                                    ) : (
                                        <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border border-amber-200">
                                            Verification Pending
                                        </span>
                                    )}
                                </div>
                                <h1 className="text-xl sm:text-3xl font-black text-on-surface truncate">{provider?.name || 'Service Partner'}</h1>
                                <p className="text-xs sm:text-sm text-on-surface-variant truncate">
                                    Category: <span className="font-bold text-on-surface capitalize">{catInfo?.label || provider?.category || 'General'}</span>
                                </p>
                            </div>
                        </div>

                        {/* Availability Toggle & Edit Profile Actions */}
                        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:flex lg:flex-row items-stretch lg:items-center gap-2.5 sm:gap-3 w-full lg:w-auto shrink-0">
                            <button
                                type="button"
                                onClick={() => setPhotoModalOpen(true)}
                                className="h-12 px-4 bg-white border border-outline-variant/40 rounded-2xl flex items-center justify-center gap-2 text-xs font-bold text-on-surface hover:bg-surface-container transition-colors shadow-xs cursor-pointer"
                                title="Edit or upload profile photo"
                            >
                                <Camera className="w-4 h-4 text-primary" />
                                <span>{provider?.photoURL || provider?.image ? 'Edit Photo' : 'Add Photo'}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setPortfolioModalOpen(true)}
                                className="h-12 px-4 bg-white border border-outline-variant/40 rounded-2xl flex items-center justify-center gap-2 text-xs font-bold text-on-surface hover:bg-surface-container transition-colors shadow-xs cursor-pointer"
                            >
                                <ImageIcon className="w-4 h-4 text-primary" />
                                <span>Manage Portfolio</span>
                                {Array.isArray(provider?.portfolio) && provider.portfolio.length > 0 && (
                                    <span className="bg-[#e6f4f1] text-[#004d4c] px-2 py-0.5 rounded-full text-[10px] font-extrabold">
                                        {provider.portfolio.length}
                                    </span>
                                )}
                            </button>
                            <Link
                                to="/provider-setup"
                                className="h-12 px-4 bg-white border border-outline-variant/40 rounded-2xl flex items-center justify-center gap-2 text-xs font-bold text-on-surface hover:bg-surface-container transition-colors shadow-xs"
                            >
                                <User className="w-4 h-4 text-primary" /> Edit Profile
                            </Link>
                            <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-outline-variant/30 flex items-center gap-4 shadow-xs w-full min-[420px]:col-span-2 lg:w-auto justify-between">
                                <div>
                                    <p className="text-xs font-bold text-on-surface">Duty Status</p>
                                    <p className="text-[11px] text-on-surface-variant font-medium">
                                        {provider?.available ? 'Accepting new doorstep requests' : 'Currently Offline'}
                                    </p>
                                </div>
                                <button
                                    onClick={handleToggleAvailability}
                                    className="cursor-pointer"
                                >
                                    {provider?.available ? (
                                        <ToggleRight className="w-8 h-8 text-primary shrink-0" />
                                    ) : (
                                        <ToggleLeft className="w-8 h-8 text-outline shrink-0" />
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Account Suspension Banner */}
                {provider?.status === 'suspended' && (
                    <div className="bg-red-50 border-b border-red-200 py-3.5 px-4 sm:px-8">
                        <div className="max-w-container-max mx-auto flex items-start gap-3 text-red-900">
                            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
                            <div className="text-xs space-y-0.5">
                                <p className="font-black text-sm">Account Suspended by Administration</p>
                                <p className="font-medium text-red-800">
                                    Reason: <span className="font-bold">{provider.suspensionReason || 'Terms and quality guidelines violation'}</span>.
                                    While your account is suspended, your profile is hidden from customer discovery and new bookings cannot be placed. Existing past bookings, reviews, and audit logs are safely preserved. Contact <span className="font-bold underline">support@servicehub.in</span> to appeal this moderation action.
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {/* Verification Needs Attention Banner */}
                {provider?.verificationStatus === 'rejected' && (
                    <div className="bg-amber-50 border-b border-amber-200 py-3 px-4 sm:px-8">
                        <div className="max-w-container-max mx-auto flex items-start gap-3 text-amber-900 text-xs">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                            <div>
                                <p className="font-bold text-sm">Verification Needs Attention</p>
                                <p className="font-medium">
                                    Reason: <span className="font-semibold">{provider.rejectionReason || 'Incomplete details'}</span>.
                                    Please click &quot;Edit Profile&quot; to update your credentials and submit for re-verification.
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                <main className="max-w-container-max mx-auto px-4 sm:px-8 py-6 sm:py-10 flex-1 w-full max-w-full min-w-0 space-y-6 sm:space-y-8">
                    {/* STATS OVERVIEW */}
                    <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-6 w-full">
                        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-outline-variant/30 shadow-xs flex items-center gap-3.5 min-w-0">
                            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-lg sm:text-xl shrink-0">
                                🔔
                            </div>
                            <div className="min-w-0">
                                <p className="text-xl sm:text-2xl font-extrabold text-on-surface">{bookings.filter(b => b.status === 'pending').length}</p>
                                <p className="text-xs text-on-surface-variant font-medium truncate">Pending Job Requests</p>
                            </div>
                        </div>

                        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-outline-variant/30 shadow-xs flex items-center gap-3.5 min-w-0">
                            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold text-lg sm:text-xl shrink-0">
                                ⚡
                            </div>
                            <div className="min-w-0">
                                <p className="text-xl sm:text-2xl font-extrabold text-on-surface">
                                    {bookings.filter(b => ['accepted', 'on_the_way', 'arrived', 'in_progress'].includes(b.status)).length}
                                </p>
                                <p className="text-xs text-on-surface-variant font-medium truncate">Active Accepted Jobs</p>
                            </div>
                        </div>

                        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-outline-variant/30 shadow-xs flex items-center gap-3.5 min-w-0 min-[420px]:col-span-2 sm:col-span-1">
                            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-secondary/10 text-secondary flex items-center justify-center font-bold text-lg sm:text-xl shrink-0">
                                💰
                            </div>
                            <div className="min-w-0">
                                <p className="text-xl sm:text-2xl font-extrabold text-on-surface">
                                    ₹{bookings.filter(b => b.status === 'completed').reduce((sum, b) => sum + (b.price || 399), 0)}
                                </p>
                                <p className="text-xs text-on-surface-variant font-medium truncate">Earned Payouts</p>
                            </div>
                        </div>
                    </div>

                    {/* FILTER TABS */}
                    <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-2 border-b border-outline-variant/30">
                        {['all', 'pending', 'accepted', 'completed', 'rejected', 'cancelled'].map(st => (
                            <button
                                key={st}
                                onClick={() => setFilter(st)}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${filter === st ? 'bg-primary text-white shadow-xs' : 'bg-surface-container/60 text-on-surface-variant hover:bg-surface-container'}`}
                            >
                                {st === 'all' ? 'All' : formatBookingStatus(st)} ({st === 'all'
                                    ? bookings.length
                                    : st === 'accepted'
                                        ? bookings.filter(b => ACTIVE_ACCEPTED_STATUSES.includes(b.status)).length
                                        : bookings.filter(b => b.status === st).length})
                            </button>
                        ))}
                    </div>

                    {/* BOOKINGS LIST */}
                    {loading ? (
                        <LoadingSpinner text="Fetching doorstep service requests..." />
                    ) : filteredBookings.length === 0 ? (
                        <div className="bg-white rounded-3xl p-8 sm:p-12 text-center border border-outline-variant/30 space-y-3">
                            <div className="w-14 h-14 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto text-xl font-bold">
                                📬
                            </div>
                            <h3 className="text-lg font-bold text-on-surface">No Job Requests Found</h3>
                            <p className="text-xs text-on-surface-variant">Incoming service requests from customers in your area will appear here live.</p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {filteredBookings.map(b => {
                                const isBusy = updatingBookingId === b.id;
                                const statusBadgeClass = STATUS_STYLES[b.status] || STATUS_STYLES.pending;
                                return (
                                <div key={b.id} className="bg-white rounded-2xl p-5 sm:p-6 border border-outline-variant/30 shadow-xs flex flex-col sm:flex-row justify-between gap-4 w-full max-w-full min-w-0">
                                    <div className="space-y-2 w-full max-w-full min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-extrabold text-sm sm:text-base text-on-surface truncate">Customer: {b.userName || 'Customer'}</span>
                                            <span className={`text-[10px] sm:text-[11px] font-extrabold px-2.5 py-0.5 rounded-full uppercase ${statusBadgeClass}`}>
                                                {formatBookingStatus(b.status)}
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-on-surface-variant font-mono break-all">
                                            Ref: {b.id}{b.userEmail ? ` · ${b.userEmail}` : ''}
                                        </p>
                                        <p className="text-xs text-on-surface-variant font-medium">
                                            Category: <span className="font-bold text-on-surface capitalize">{b.category || b.serviceType || 'Service'}</span>
                                        </p>
                                        <p className="text-xs text-on-surface-variant font-medium">Scheduled: <span className="font-bold text-on-surface">{b.date || 'Scheduled'}, {b.slot || 'Standard'}</span></p>
                                        {b.address && (
                                            <p className="text-xs text-on-surface-variant flex items-start gap-1.5">
                                                <MapPin className="w-3.5 h-3.5 text-[#006a69] shrink-0 mt-0.5" />
                                                <span className="break-words">{b.address}</span>
                                            </p>
                                        )}
                                        {b.landmark && (
                                            <p className="text-[11px] text-on-surface-variant">
                                                Landmark: {b.landmark}
                                            </p>
                                        )}
                                        {b.notes && <p className="text-xs text-on-surface-variant bg-surface-container/40 p-2.5 rounded-xl italic">&quot;{b.notes}&quot;</p>}
                                    </div>

                                    <div className="flex flex-row sm:flex-col justify-between items-center sm:items-end gap-3 shrink-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-outline-variant/20">
                                        <span className="text-xl sm:text-2xl font-black text-primary">{formatCurrency(b.price)}</span>

                                        <div className="flex flex-wrap items-center justify-end gap-2">
                                            {b.status === 'pending' && (
                                                <>
                                                    <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() => handleStatusUpdate(b.id, 'accepted')}
                                                        className="px-3.5 py-2 bg-primary text-white font-extrabold text-xs rounded-xl shadow-xs hover:bg-primary/90 transition-all cursor-pointer disabled:opacity-50"
                                                    >
                                                        Accept Booking
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() => handleStatusUpdate(b.id, 'rejected')}
                                                        className="px-3 py-2 bg-surface-container text-on-surface-variant font-bold text-xs rounded-xl hover:bg-surface-variant transition-colors cursor-pointer disabled:opacity-50"
                                                    >
                                                        Decline
                                                    </button>
                                                </>
                                            )}

                                            {['accepted', 'on_the_way', 'arrived', 'in_progress'].includes(b.status) && (
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => handleStatusUpdate(b.id, 'completed')}
                                                    className="px-4 py-2 bg-secondary text-white font-extrabold text-xs rounded-xl shadow-xs hover:bg-secondary/90 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                                >
                                                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark Completed ✓
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                );
                            })}
                        </div>
                    )}
                </main>

                {/* Portfolio Management Modal */}
                <PortfolioModal
                    isOpen={portfolioModalOpen}
                    onClose={() => setPortfolioModalOpen(false)}
                    providerId={currentUser?.uid}
                    portfolio={provider?.portfolio || []}
                    onPortfolioUpdated={(updatedPortfolio) => {
                        setProvider(prev => ({ ...prev, portfolio: updatedPortfolio }));
                    }}
                />

                {/* Profile Photo Modal */}
                <ProfilePhotoModal
                    isOpen={photoModalOpen}
                    onClose={() => setPhotoModalOpen(false)}
                    providerId={currentUser?.uid}
                    currentPhotoURL={provider?.photoURL || provider?.image || ''}
                    providerName={provider?.name || 'Service Partner'}
                    gender={provider?.gender}
                    category={provider?.category}
                    onPhotoUpdated={(newUrl) => {
                        setProvider(prev => ({
                            ...prev,
                            photoURL: newUrl,
                            image: newUrl
                        }));
                    }}
                />

                <Footer />
            </div>
        </PageTransition>
    );
};

export default ProviderDashboard;
