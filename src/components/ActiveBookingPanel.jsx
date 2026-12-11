import { Link } from 'react-router-dom';
import { Calendar, CheckCircle2, Clock, Navigation, Radio, Tag } from 'lucide-react';
import { formatBookingStatus, formatCurrency, STATUS_STYLES } from '../utils/helpers';

/**
 * Displays an existing active booking for (customer, provider) in place of the booking form.
 */
const ActiveBookingPanel = ({ booking }) => {
    if (!booking) return null;

    const statusBadgeClass = STATUS_STYLES[booking.status] || STATUS_STYLES.pending;
    const isOnTheWay = booking.status === 'on_the_way';

    return (
        <div className="bg-white/95 backdrop-blur-md p-5 sm:p-6 rounded-2xl border border-[#006a69]/30 shadow-lg space-y-4 w-full">
            <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e6f4f1] text-[#006a69] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="space-y-1 min-w-0 flex-1">
                    <h3 className="text-base sm:text-lg font-extrabold text-[#0b1c30] leading-snug">
                        You already have an active booking with this provider
                    </h3>
                    <p className="text-xs text-[#3d4949]">
                        Booking Reference:{' '}
                        <span className="font-mono font-bold text-[#0b1c30] break-all">{booking.id}</span>
                    </p>
                </div>
            </div>

            {isOnTheWay && (
                <div className="bg-[#e6f4f1] border border-[#006a69]/25 rounded-xl p-3 flex items-center gap-2.5 text-xs font-extrabold text-[#006a69]">
                    <Radio className="w-4 h-4 animate-pulse shrink-0" />
                    <span>Your service provider is on the way</span>
                </div>
            )}

            <div className="bg-[#f8f9ff] rounded-xl p-4 border border-outline-variant/25 space-y-2.5 text-xs sm:text-sm">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[#3d4949] font-medium">Status</span>
                    <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${statusBadgeClass}`}>
                        {formatBookingStatus(booking.status)}
                    </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                    <span className="text-[#3d4949] font-medium flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-[#006a69]" /> Category
                    </span>
                    <span className="font-bold text-[#0b1c30] capitalize">
                        {booking.category || booking.serviceType || 'Service'}
                    </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                    <span className="text-[#3d4949] font-medium flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#006a69]" /> Date
                    </span>
                    <span className="font-bold text-[#0b1c30]">{booking.date || 'Scheduled'}</span>
                </div>

                <div className="flex items-center justify-between gap-2">
                    <span className="text-[#3d4949] font-medium flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#006a69]" /> Time Slot
                    </span>
                    <span className="font-bold text-[#0b1c30]">{booking.slot || 'Standard'}</span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant/20">
                    <span className="text-[#3d4949] font-bold">Booking Price</span>
                    <span className="text-base font-black text-[#006a69]">
                        {formatCurrency(booking.price)}
                    </span>
                </div>
            </div>

            <div className="flex flex-col gap-2.5">
                {isOnTheWay && (
                    <Link
                        to="/my-bookings#live-tracking-section"
                        className="w-full py-3 px-4 bg-[#006c49] hover:bg-[#00563a] text-white rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors shadow-sm"
                    >
                        <Navigation className="w-4 h-4" />
                        <span>Track Provider Live</span>
                    </Link>
                )}

                <Link
                    to="/my-bookings"
                    className="w-full py-3 px-4 bg-[#006a69] hover:bg-[#005655] text-white rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors shadow-sm"
                >
                    <span>View Existing Booking in My Bookings</span>
                </Link>
            </div>
        </div>
    );
};

export default ActiveBookingPanel;
