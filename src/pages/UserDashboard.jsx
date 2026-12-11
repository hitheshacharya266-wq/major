import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToUserBookings, createReview, getProviderStats } from '../firebase/firestoreService';
import { formatCurrency, formatBookingStatus, STATUS_STYLES } from '../utils/helpers';
import PageTransition from '../components/PageTransition';
import LoadingSpinner from '../components/LoadingSpinner';
import Footer from '../components/Footer';
import ProviderAvatar from '../components/ProviderAvatar';
import CustomerTrackingPanel from '../components/CustomerTrackingPanel';
import { Link } from 'react-router-dom';
import { Search, MapPin, CreditCard, HelpCircle, Navigation, AlertTriangle } from 'lucide-react';
import ReportModal from '../components/ReportModal';
import toast from 'react-hot-toast';

const UserDashboard = () => {
    const { currentUser, userProfile } = useAuth();
    const [bookings, setBookings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filterStatus, setFilterStatus] = useState('all');
    
    // Review modal state
    const [reviewBooking, setReviewBooking] = useState(null);
    const [reviewRating, setReviewRating] = useState(5);
    const [reviewComment, setReviewComment] = useState('');
    const [submittingReview, setSubmittingReview] = useState(false);

    // Complaint modal state
    const [reportTarget, setReportTarget] = useState(null);

    useEffect(() => {
        if (!currentUser) return;

        const unsubscribe = subscribeToUserBookings(
            currentUser.uid,
            (userBookings) => {
                setBookings(userBookings || []);
                setLoading(false);
            },
            (err) => {
                console.error('Error subscribing to user bookings:', err);
                setLoading(false);
            }
        );

        return () => unsubscribe();
    }, [currentUser]);

    const handleOpenReviewModal = (booking) => {
        setReviewBooking(booking);
        setReviewRating(5);
        setReviewComment('');
    };

    const handleCloseReviewModal = () => {
        setReviewBooking(null);
    };

    const handleSubmitReview = async (e) => {
        e.preventDefault();
        if (!reviewBooking) return;

        setSubmittingReview(true);
        try {
            await createReview({
                bookingId: reviewBooking.id,
                providerId: reviewBooking.providerId,
                customerId: currentUser.uid,
                customerName: userProfile?.fullName || userProfile?.name || currentUser.displayName || 'Customer',
                rating: Number(reviewRating),
                comment: reviewComment.trim(),
            });

            await getProviderStats(reviewBooking.providerId);

            setBookings(prev => prev.map(b => b.id === reviewBooking.id ? { ...b, reviewed: true, rating: reviewRating } : b));
            toast.success('Thank you for your review! ⭐');
            handleCloseReviewModal();
        } catch (err) {
            console.error('Failed to submit review:', err);
            toast.error('Failed to submit review. Please try again.');
        } finally {
            setSubmittingReview(false);
        }
    };

    const userName = userProfile?.fullName || userProfile?.name || currentUser?.displayName || 'Customer';

    const ACTIVE_ACCEPTED_STATUSES = ['accepted', 'on_the_way', 'arrived', 'in_progress'];
    const filteredBookings = bookings.filter(b => {
        if (filterStatus === 'all') return true;
        if (filterStatus === 'accepted') return ACTIVE_ACCEPTED_STATUSES.includes(b.status);
        return b.status === filterStatus;
    });

    return (
        <PageTransition>
            <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col bg-[#f8f9ff] font-sans text-on-surface">
                
                {/* HERO HEADER BANNER (Centered) */}
                <section className="bg-white border-b border-outline-variant/30 py-6 sm:py-8 w-full">
                    <div 
                        className="px-4 sm:px-6 md:px-8 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"
                        style={{ maxWidth: '1280px', marginLeft: 'auto', marginRight: 'auto', width: '100%' }}
                    >
                        <div className="text-left space-y-1">
                            <span className="text-[11px] font-black uppercase tracking-widest text-[#004d4c] bg-[#e6f4f1] px-2.5 py-0.5 rounded-md inline-block">CUSTOMER PORTAL</span>
                            <h1 className="text-2xl sm:text-3xl font-black text-on-surface tracking-tight">Welcome back, {userName}!</h1>
                            <p className="text-xs sm:text-sm text-on-surface-variant font-medium">Here's what's happening with your services</p>
                        </div>

                        <Link
                            to="/search"
                            className="h-11 px-5 bg-[#004d4c] text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md hover:bg-[#004d4c]/90 transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                        >
                            <Search className="w-4 h-4 shrink-0" /> Book New Service
                        </Link>
                    </div>
                </section>

                <main 
                    className="px-4 sm:px-6 md:px-8 py-6 sm:py-10 flex-1 w-full space-y-6 sm:space-y-8"
                    style={{ maxWidth: '1280px', marginLeft: 'auto', marginRight: 'auto', width: '100%' }}
                >
                    
                    {/* STATS OVERVIEW CARDS (Responsive across Mobile & Desktop) */}
                    <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-3 sm:gap-6 items-stretch w-full">
                        <div className="bg-white rounded-2xl p-3.5 sm:p-6 border border-outline-variant/30 shadow-2xs flex flex-row min-[420px]:flex-col sm:flex-row items-center gap-3 text-left min-[420px]:text-center sm:text-left min-w-0">
                            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-[#e6f4f1] text-[#004d4c] flex items-center justify-center font-bold text-lg sm:text-xl shrink-0">
                                📋
                            </div>
                            <div className="min-w-0">
                                <p className="text-xl sm:text-3xl font-black text-on-surface">{bookings.length}</p>
                                <p className="text-[11px] sm:text-xs text-on-surface-variant font-bold truncate">Total Bookings</p>
                            </div>
                        </div>

                        <div className="bg-white rounded-2xl p-3.5 sm:p-6 border border-outline-variant/30 shadow-2xs flex flex-row min-[420px]:flex-col sm:flex-row items-center gap-3 text-left min-[420px]:text-center sm:text-left min-w-0">
                            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-lg sm:text-xl shrink-0">
                                ⏳
                            </div>
                            <div className="min-w-0">
                                <p className="text-xl sm:text-3xl font-black text-on-surface">
                                    {bookings.filter(b => ['pending', 'accepted', 'on_the_way', 'arrived', 'in_progress'].includes(b.status)).length}
                                </p>
                                <p className="text-[11px] sm:text-xs text-on-surface-variant font-bold truncate">Active / Pending</p>
                            </div>
                        </div>

                        <div className="bg-white rounded-2xl p-3.5 sm:p-6 border border-outline-variant/30 shadow-2xs flex flex-row min-[420px]:flex-col sm:flex-row items-center gap-3 text-left min-[420px]:text-center sm:text-left min-w-0">
                            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-lg sm:text-xl shrink-0">
                                ✅
                            </div>
                            <div className="min-w-0">
                                <p className="text-xl sm:text-3xl font-black text-on-surface">
                                    {bookings.filter(b => b.status === 'completed').length}
                                </p>
                                <p className="text-[11px] sm:text-xs text-on-surface-variant font-bold truncate">Completed</p>
                            </div>
                        </div>
                    </div>

                    {/* LIVE TRACKING SECTION (Visible only when booking is on_the_way) */}
                    {bookings
                        .filter(b => b.status === 'on_the_way')
                        .map(activeBooking => (
                            <div key={`track-${activeBooking.id}`} id="live-tracking-section">
                                <CustomerTrackingPanel
                                    booking={activeBooking}
                                    currentUserId={currentUser?.uid}
                                />
                            </div>
                        ))}

                    {/* TABS HEADER */}
                    <div className="border-b border-outline-variant/30 flex gap-4 sm:gap-6 text-xs sm:text-sm font-extrabold overflow-x-auto scrollbar-none pt-2 w-full">
                        <span className="text-[#004d4c] border-b-2 border-[#004d4c] pb-2 cursor-pointer shrink-0">
                            My Bookings
                        </span>
                        {['all', 'pending', 'accepted', 'completed', 'rejected', 'cancelled'].map(st => (
                            <button
                                key={st}
                                onClick={() => setFilterStatus(st)}
                                className={`pb-2 transition-colors cursor-pointer shrink-0 ${filterStatus === st ? 'text-[#004d4c] font-black underline' : 'text-on-surface-variant hover:text-[#004d4c]'}`}
                            >
                                {st === 'all' ? 'All' : formatBookingStatus(st)} ({st === 'all'
                                    ? bookings.length
                                    : st === 'accepted'
                                        ? bookings.filter(b => ACTIVE_ACCEPTED_STATUSES.includes(b.status)).length
                                        : bookings.filter(b => b.status === st).length})
                            </button>
                        ))}
                    </div>

                    {/* MAIN DASHBOARD CONTENT (2 Columns Grid on Desktop: Booking List + Quick Actions Container) */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start w-full">
                        
                        {/* LEFT COLUMN: BOOKINGS LIST (7 Cols on Desktop) */}
                        <div className="lg:col-span-7 flex flex-col gap-4 w-full">
                            {loading ? (
                                <LoadingSpinner text="Fetching your service bookings..." />
                            ) : filteredBookings.length === 0 ? (
                                <div className="bg-white rounded-3xl p-8 sm:p-12 text-center border border-outline-variant/30 space-y-4">
                                    <div className="w-14 h-14 bg-[#e6f4f1] text-[#004d4c] rounded-2xl flex items-center justify-center mx-auto text-2xl font-bold">
                                        📦
                                    </div>
                                    <h3 className="text-lg sm:text-xl font-black text-on-surface">No Bookings Found</h3>
                                    <p className="text-xs sm:text-sm text-on-surface-variant max-w-sm mx-auto font-medium">
                                        Need help with plumbing, electrical work, or AC maintenance? Find certified pros near you.
                                    </p>
                                    <Link
                                        to="/search"
                                        className="h-11 px-6 bg-[#004d4c] text-white font-extrabold text-xs sm:text-sm rounded-xl inline-flex items-center justify-center shadow-md"
                                    >
                                        Browse Services Now
                                    </Link>
                                </div>
                            ) : (
                                filteredBookings.map(b => {
                                    const priceVal = (typeof b.price === 'number' && b.price > 0) ? b.price : 399;
                                    return (
                                        <div key={b.id} className="bg-white rounded-2xl p-4 sm:p-5 border border-outline-variant/30 shadow-2xs flex flex-col sm:flex-row justify-between gap-4 items-start text-left w-full">
                                            <div className="flex items-start gap-3 flex-1 min-w-0">
                                                <ProviderAvatar name={b.providerName || 'Service Technician'} gender={b.gender} category={b.category || b.serviceType} photoURL={b.photoURL || b.image} size="md" showCategoryBadge />
                                                <div className="space-y-1 flex-1 min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-black text-sm sm:text-base text-on-surface truncate">{b.providerName || 'Service Technician'}</span>
                                                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider ${STATUS_STYLES[b.status] || STATUS_STYLES.pending}`}>
                                                            {formatBookingStatus(b.status)}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-on-surface-variant font-medium">Category: <span className="font-bold text-on-surface capitalize">{b.category || b.serviceType || 'Service'}</span></p>
                                                    <p className="text-xs text-on-surface-variant font-medium">Scheduled: <span className="font-bold text-on-surface">{b.date || 'Scheduled'}, {b.slot || 'Standard'}</span></p>
                                                    <p className="text-[11px] text-on-surface-variant font-mono">Ref: {b.id}</p>
                                                    {b.address && <p className="text-xs text-on-surface-variant truncate max-w-md">📍 {b.address}</p>}
                                                </div>
                                            </div>

                                            {/* Right Price & Details Link (Matching Target Spec) */}
                                            <div className="flex flex-col sm:items-end gap-1 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-outline-variant/20">
                                                <span className="text-xl sm:text-2xl font-black text-on-surface text-right">{formatCurrency(priceVal)}</span>
                                                <div className="flex items-center gap-2">
                                                    {b.status === 'completed' && !b.reviewed && (
                                                        <button
                                                            onClick={() => handleOpenReviewModal(b)}
                                                            className="h-8 px-3 text-xs font-extrabold bg-amber-50 text-amber-700 rounded-lg hover:bg-amber-100 transition-colors flex items-center justify-center border border-amber-200"
                                                        >
                                                            Rate Pro
                                                        </button>
                                                    )}
                                                    <Link
                                                        to={`/provider/${b.providerId}`}
                                                        className="text-xs font-extrabold text-[#004d4c] hover:underline transition-colors flex items-center justify-center py-0.5"
                                                    >
                                                        View Details
                                                    </Link>
                                                    <button
                                                        type="button"
                                                        onClick={() => setReportTarget({
                                                            targetId: b.providerId,
                                                            targetName: b.providerName || 'Service Provider',
                                                            bookingId: b.id
                                                        })}
                                                        className="text-[11px] font-bold text-red-600 hover:text-red-700 hover:underline transition-colors flex items-center gap-1 cursor-pointer ml-1"
                                                        title="File a complaint regarding this booking"
                                                    >
                                                        <AlertTriangle className="w-3 h-3" /> Report
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* RIGHT COLUMN: QUICK ACTIONS CONTAINER (5 Cols on Desktop - Soft Mint Card) */}
                        <div className="lg:col-span-5 w-full">
                            <div className="bg-[#e6f4f1] rounded-3xl p-6 border border-[#004d4c]/15 shadow-2xs space-y-4 text-left">
                                <h3 className="font-black text-base sm:text-lg text-[#004d4c]">Quick Actions</h3>
                                <div className="space-y-3">
                                    <div
                                        onClick={() => {
                                            const el = document.getElementById('live-tracking-section');
                                            if (el) {
                                                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                            } else {
                                                toast('Live tracking appears automatically once your provider starts the journey.');
                                            }
                                        }}
                                        className="bg-white p-3.5 rounded-2xl border border-outline-variant/20 flex items-center gap-3 shadow-2xs hover:border-[#004d4c] transition-colors cursor-pointer"
                                    >
                                        <div className="w-10 h-10 rounded-xl bg-[#e6f4f1] text-[#004d4c] flex items-center justify-center font-bold shrink-0">
                                            <Navigation className="w-5 h-5 text-[#004d4c]" />
                                        </div>
                                        <div>
                                            <p className="text-xs sm:text-sm font-black text-on-surface">Track Booking</p>
                                            <p className="text-[11px] text-on-surface-variant font-medium">
                                                {bookings.some(b => b.status === 'on_the_way') ? 'Provider on the way — tap to view' : 'Real-time updates'}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="bg-white p-3.5 rounded-2xl border border-outline-variant/20 flex items-center gap-3 shadow-2xs hover:border-[#004d4c] transition-colors cursor-pointer">
                                        <div className="w-10 h-10 rounded-xl bg-[#e6f4f1] text-[#004d4c] flex items-center justify-center font-bold shrink-0">
                                            <MapPin className="w-5 h-5 text-[#004d4c]" />
                                        </div>
                                        <div>
                                            <p className="text-xs sm:text-sm font-black text-on-surface">My Addresses</p>
                                            <p className="text-[11px] text-on-surface-variant font-medium">Manage locations</p>
                                        </div>
                                    </div>

                                    <div className="bg-white p-3.5 rounded-2xl border border-outline-variant/20 flex items-center gap-3 shadow-2xs hover:border-[#004d4c] transition-colors cursor-pointer">
                                        <div className="w-10 h-10 rounded-xl bg-[#e6f4f1] text-[#004d4c] flex items-center justify-center font-bold shrink-0">
                                            <CreditCard className="w-5 h-5 text-[#004d4c]" />
                                        </div>
                                        <div>
                                            <p className="text-xs sm:text-sm font-black text-on-surface">Payment Methods</p>
                                            <p className="text-[11px] text-on-surface-variant font-medium">Saved cards & UPI</p>
                                        </div>
                                    </div>

                                    <div className="bg-[#004d4c] text-white p-3.5 rounded-2xl border border-[#004d4c] flex items-center gap-3 shadow-xs transition-colors cursor-pointer">
                                        <div className="w-10 h-10 rounded-xl bg-white/20 text-white flex items-center justify-center font-bold shrink-0">
                                            <HelpCircle className="w-5 h-5 text-white" />
                                        </div>
                                        <div>
                                            <p className="text-xs sm:text-sm font-black text-white">Help & Support</p>
                                            <p className="text-[11px] text-white/80 font-medium">Get assistance</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                    </div>
                </main>

                {/* Review Rating Modal */}
                {reviewBooking && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
                        <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-outline-variant/40 space-y-4">
                            <h3 className="text-lg font-black text-on-surface">Rate Your Service Experience</h3>
                            <p className="text-xs text-on-surface-variant">
                                How was your service with <span className="font-bold">{reviewBooking.providerName}</span>?
                            </p>
                            <form onSubmit={handleSubmitReview} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-on-surface mb-1">Rating</label>
                                    <div className="flex items-center gap-2">
                                        {[1, 2, 3, 4, 5].map(star => (
                                            <button
                                                type="button"
                                                key={star}
                                                onClick={() => setReviewRating(star)}
                                                className={`text-2xl cursor-pointer ${star <= reviewRating ? 'text-amber-400' : 'text-gray-300'}`}
                                            >
                                                ★
                                            </button>
                                        ))}
                                        <span className="text-xs font-bold text-on-surface ml-2">{reviewRating} / 5 Stars</span>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-on-surface mb-1">Feedback Comment</label>
                                    <textarea
                                        rows={3}
                                        value={reviewComment}
                                        onChange={(e) => setReviewComment(e.target.value)}
                                        placeholder="Share details about the service quality..."
                                        className="w-full bg-surface-container/50 border border-outline-variant/40 rounded-xl p-3 text-xs text-on-surface outline-none focus:border-primary resize-none"
                                        required
                                    />
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                    <button
                                        type="button"
                                        onClick={handleCloseReviewModal}
                                        className="px-4 py-2 text-xs font-bold text-on-surface-variant hover:bg-surface-container rounded-xl cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={submittingReview}
                                        className="px-4 py-2 bg-[#004d4c] text-white font-bold text-xs rounded-xl shadow-md disabled:opacity-50 cursor-pointer"
                                    >
                                        {submittingReview ? 'Submitting...' : 'Submit Rating'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Complaint / Report Modal */}
                <ReportModal
                    isOpen={!!reportTarget}
                    onClose={() => setReportTarget(null)}
                    targetType="booking"
                    targetId={reportTarget?.targetId}
                    targetName={reportTarget?.targetName}
                    bookingId={reportTarget?.bookingId}
                />

                <Footer />
            </div>
        </PageTransition>
    );
};

export default UserDashboard;
