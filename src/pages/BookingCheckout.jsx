import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
    subscribeToProviderProfile,
    createBooking,
    createNotification,
    subscribeToActiveBookingForProvider,
    subscribeToUserAddresses
} from '../firebase/firestoreService';
import { formatCurrency, isProviderBookable } from '../utils/helpers';
import PageTransition from '../components/PageTransition';
import LoadingSpinner from '../components/LoadingSpinner';
import Footer from '../components/Footer';
import ProviderAvatar from '../components/ProviderAvatar';
import ActiveBookingPanel from '../components/ActiveBookingPanel';
import AddressSelectorModal from '../components/AddressSelectorModal';
import {
    Calendar, Clock, MapPin, CreditCard, ShieldCheck, ArrowRight,
    ArrowLeft, CheckCircle2, AlertCircle, Wrench
} from 'lucide-react';
import toast from 'react-hot-toast';

const BookingCheckout = () => {
    const { providerId } = useParams();
    const { currentUser, userProfile } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const submitLockRef = useRef(false);

    const [step, setStep] = useState(1);
    const [provider, setProvider] = useState(null);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [activeBooking, setActiveBooking] = useState(null);
    const [checkingActiveBooking, setCheckingActiveBooking] = useState(true);

    // Form inputs
    const todayIso = new Date().toISOString().split('T')[0];
    const [selectedDate, setSelectedDate] = useState(todayIso);
    const [selectedSlot, setSelectedSlot] = useState('10:00 AM - 12:00 PM');
    const [address, setAddress] = useState(userProfile?.address || '');
    const [selectedAddressMeta, setSelectedAddressMeta] = useState(null);
    const [savedAddresses, setSavedAddresses] = useState([]);
    const [addressModalOpen, setAddressModalOpen] = useState(false);
    const [customerLocation, setCustomerLocation] = useState(null);
    const [locatingCustomer, setLocatingCustomer] = useState(false);
    const [instructions, setInstructions] = useState('');
    const [paymentMethod, setPaymentMethod] = useState('cod');

    useEffect(() => {
        if (userProfile?.address) {
            setAddress((prev) => prev || userProfile.address);
        }
    }, [userProfile?.address]);

    // Subscribe to customer's saved addresses
    useEffect(() => {
        if (!currentUser?.uid) return undefined;
        const unsubscribe = subscribeToUserAddresses(
            currentUser.uid,
            (list) => {
                setSavedAddresses(list || []);
                if (list && list.length > 0) {
                    setSelectedAddressMeta((prev) => prev || list[0]);
                    setAddress((prev) => prev || list[0].fullAddress || '');
                    setCustomerLocation((prev) =>
                        prev ||
                        (Number.isFinite(list[0].latitude) && Number.isFinite(list[0].longitude)
                            ? { latitude: list[0].latitude, longitude: list[0].longitude }
                            : null)
                    );
                }
            }
        );
        return () => unsubscribe();
    }, [currentUser?.uid]);

    const handleSelectSavedAddress = (addr) => {
        if (!addr) return;
        setSelectedAddressMeta(addr);
        setAddress(addr.fullAddress || '');
        if (Number.isFinite(addr.latitude) && Number.isFinite(addr.longitude)) {
            setCustomerLocation({ latitude: addr.latitude, longitude: addr.longitude });
        }
    };

    useEffect(() => {
        let isMounted = true;

        const unsubscribe = subscribeToProviderProfile(
            providerId,
            (data) => {
                if (!isMounted) return;
                if (data) {
                    setProvider(data);
                } else {
                    setProvider({
                        id: providerId,
                        uid: providerId,
                        name: 'Service Professional',
                        category: 'general',
                        price: 399,
                        available: false
                    });
                }
                setLoading(false);
            },
            (err) => {
                console.error('Error subscribing to provider profile for checkout:', err);
                if (isMounted) {
                    setProvider({
                        id: providerId,
                        uid: providerId,
                        name: 'Service Professional',
                        category: 'general',
                        price: 399,
                        available: false
                    });
                    setLoading(false);
                }
            }
        );

        return () => {
            isMounted = false;
            unsubscribe();
        };
    }, [providerId]);

    // Subscribe to existing active booking for this customer + provider
    useEffect(() => {
        const targetProviderId = provider?.uid || provider?.id || providerId;
        if (!currentUser?.uid || !targetProviderId) {
            setCheckingActiveBooking(false);
            return;
        }
        setCheckingActiveBooking(true);
        const unsubscribe = subscribeToActiveBookingForProvider(
            currentUser.uid,
            targetProviderId,
            (existing) => {
                setActiveBooking(existing);
                setCheckingActiveBooking(false);
            },
            () => setCheckingActiveBooking(false)
        );
        return () => unsubscribe();
    }, [currentUser?.uid, provider?.uid, provider?.id, providerId]);

    const handleCreateBooking = async () => {
        if (submitLockRef.current || submitting) return;

        if (!currentUser) {
            toast.error('Please sign in to confirm your booking');
            navigate('/login');
            return;
        }

        if (activeBooking) {
            toast.error('You already have an active booking with this provider.');
            return;
        }

        if (providerId?.startsWith('demo-')) {
            toast.error('Demo provider selected. Please select a registered real provider for live booking.');
            navigate('/search');
            return;
        }

        if (!isProviderBookable(provider)) {
            toast.error('This service provider is currently offline or unavailable for new bookings.');
            return;
        }

        if (!address.trim()) {
            toast.error('Please enter your service address.');
            setStep(1);
            return;
        }

        submitLockRef.current = true;
        setSubmitting(true);
        try {
            const targetProviderId = provider?.uid || provider?.id || providerId;
            const targetProviderName = provider?.name || provider?.fullName || provider?.displayName || 'Service Professional';
            const customerName =
                userProfile?.fullName?.trim() ||
                userProfile?.name?.trim() ||
                currentUser.displayName?.trim() ||
                'Customer';
            const basePrice = (typeof provider?.price === 'number' && provider.price > 0) ? provider.price : 399;

            const bookingData = {
                userId: currentUser.uid,
                userName: customerName,
                userEmail: currentUser.email || '',
                providerId: targetProviderId,
                providerName: targetProviderName,
                gender: provider?.gender || 'male',
                photoURL: provider?.photoURL || provider?.image || '',
                category: provider?.category || 'general',
                ...(location.state?.selectedService ? { serviceType: location.state.selectedService } : {}),
                date: selectedDate,
                slot: selectedSlot,
                address: address.trim(),
                ...(selectedAddressMeta?.label ? { addressLabel: selectedAddressMeta.label } : {}),
                ...(selectedAddressMeta?.landmark ? { landmark: selectedAddressMeta.landmark } : {}),
                ...(selectedAddressMeta?.contactName ? { contactName: selectedAddressMeta.contactName } : {}),
                ...(selectedAddressMeta?.contactPhone ? { contactPhone: selectedAddressMeta.contactPhone } : {}),
                ...(customerLocation ? {
                    customerLocation,
                    destinationLat: customerLocation.latitude,
                    destinationLng: customerLocation.longitude
                } : {}),
                notes: instructions.trim(),
                price: basePrice,
                paymentMethod,
                status: 'pending'
            };

            const newBookingId = await createBooking(bookingData);

            // Safely create provider notification through authenticated backend
            try {
                const notifRes = await createNotification({
                    recipientId: bookingData.providerId,
                    type: 'booking_created',
                    title: 'New Booking Request 📬',
                    message: `${bookingData.userName} requested a ${bookingData.category} service for ${bookingData.date}, ${bookingData.slot}.`,
                    bookingId: newBookingId,
                    providerId: bookingData.providerId,
                    customerId: bookingData.userId
                });
                if (!notifRes?.success) {
                    console.warn('[BookingCheckout] Provider notification could not be delivered:', notifRes?.error);
                }
            } catch (nErr) {
                console.error('Non-blocking notification error:', nErr);
            }

            toast.success('Booking confirmed successfully! 🎉');
            navigate('/my-bookings');
        } catch (err) {
            if (err?.code === 'PROVIDER_UNAVAILABLE') {
                toast.error('This service provider just went offline or is unavailable for new bookings.');
            } else if (err?.code === 'DUPLICATE_ACTIVE_BOOKING') {
                if (err.existingBooking) {
                    setActiveBooking(err.existingBooking);
                }
                toast.error('You already have an active booking with this provider.');
            } else {
                console.error('[BookingCheckout] Failed to create booking:', err);
                toast.error(err?.message || 'Failed to create booking. Please try again.');
            }
        } finally {
            submitLockRef.current = false;
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-surface">
                <LoadingSpinner text="Preparing checkout details..." />
            </div>
        );
    }

    const price = provider?.price || 399;
    const safetyFee = 49;
    const tax = Math.round(price * 0.18);
    const totalPrice = price + safetyFee + tax;

    return (
        <PageTransition>
            <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col bg-surface font-body-md text-on-surface">
                <section className="bg-surface-container-low border-b border-outline-variant/30 py-3.5 sm:py-5">
                    <div className="max-w-container-max mx-auto px-4 sm:px-8 flex items-center justify-between">
                        <button
                            onClick={() => navigate(-1)}
                            className="flex items-center gap-1.5 text-xs font-bold text-on-surface hover:text-primary transition-colors cursor-pointer"
                        >
                            <ArrowLeft className="w-4 h-4" /> Back
                        </button>
                        <span className="text-[11px] sm:text-xs font-bold text-secondary bg-secondary-container/40 px-3 py-1 rounded-full flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5" /> 256-Bit SSL Encrypted
                        </span>
                    </div>
                </section>

                <main className="max-w-container-max mx-auto px-4 sm:px-8 py-6 sm:py-10 flex-1 w-full">
                    {checkingActiveBooking ? (
                        <div className="max-w-lg mx-auto py-12">
                            <LoadingSpinner text="Checking for existing active bookings..." />
                        </div>
                    ) : activeBooking ? (
                        <div className="max-w-lg mx-auto">
                            <ActiveBookingPanel booking={activeBooking} />
                        </div>
                    ) : !isProviderBookable(provider) ? (
                        <div className="max-w-lg mx-auto bg-white rounded-3xl p-6 sm:p-8 border border-amber-200 shadow-sm text-center space-y-4">
                            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
                                <AlertCircle className="w-7 h-7" />
                            </div>
                            <h2 className="text-lg sm:text-xl font-black text-on-surface">
                                Provider Currently Unavailable
                            </h2>
                            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                                {provider?.name || 'This service provider'} is currently offline or unavailable for new bookings. Please choose another available provider.
                            </p>
                            <button
                                type="button"
                                onClick={() => navigate('/search')}
                                className="px-6 py-3 bg-[#006a69] text-white font-bold text-xs sm:text-sm rounded-xl hover:bg-[#005655] transition-colors cursor-pointer"
                            >
                                Browse Available Providers
                            </button>
                        </div>
                    ) : (
                    <>
                    {/* Stepper Bar */}
                    <div className="max-w-md mx-auto mb-6 sm:mb-10">
                        <div className="flex items-center justify-between relative px-4">
                            <div className="absolute top-1/2 left-8 right-8 h-0.5 bg-outline-variant/40 -translate-y-1/2 z-0" />

                            <div className={`relative z-10 w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-bold text-xs sm:text-sm ${step >= 1 ? 'bg-primary text-white shadow-md' : 'bg-surface-container text-on-surface-variant'}`}>
                                1
                            </div>
                            <div className={`relative z-10 w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-bold text-xs sm:text-sm ${step >= 2 ? 'bg-primary text-white shadow-md' : 'bg-surface-container text-on-surface-variant'}`}>
                                2
                            </div>
                            <div className={`relative z-10 w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-bold text-xs sm:text-sm ${step >= 3 ? 'bg-primary text-white shadow-md' : 'bg-surface-container text-on-surface-variant'}`}>
                                3
                            </div>
                        </div>
                        <div className="flex justify-between text-[11px] sm:text-xs font-bold text-on-surface mt-2 text-center">
                            <span>Service Details</span>
                            <span>Date & Time</span>
                            <span>Confirm & Pay</span>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
                        {/* LEFT FORM STEP */}
                        <div className="lg:col-span-8 space-y-6">
                            {step === 1 && (
                                <div className="bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-outline-variant/30 space-y-6 shadow-xs">
                                    <h2 className="text-lg sm:text-xl font-extrabold text-on-surface">Step 1: Service & Address Details</h2>

                                    <div className="p-4 rounded-2xl bg-surface-container/50 border border-outline-variant/30 flex items-center gap-4">
                                        <ProviderAvatar name={provider?.name} gender={provider?.gender} category={provider?.category} photoURL={provider?.photoURL || provider?.image} size="md" showCategoryBadge />
                                        <div>
                                            <h4 className="font-bold text-sm text-on-surface">{provider?.name}</h4>
                                            <p className="text-xs text-primary font-semibold capitalize">{provider?.category}</p>
                                        </div>
                                    </div>

                                    <div className="space-y-4">
                                        <div>
                                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                                <label className="block text-xs font-bold text-on-surface uppercase tracking-wider">Service Location Address</label>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setAddressModalOpen(true)}
                                                        className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-[#006a69] px-3 py-1.5 rounded-xl hover:bg-[#005655] transition-colors cursor-pointer"
                                                    >
                                                        <MapPin className="w-3.5 h-3.5" />
                                                        <span>{savedAddresses.length > 0 ? 'Saved Addresses / Add New' : 'Add & Pin Address'}</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={locatingCustomer}
                                                        onClick={() => {
                                                            if (!navigator.geolocation) {
                                                                toast.error('Geolocation is not supported by your browser.');
                                                                return;
                                                            }
                                                            setLocatingCustomer(true);
                                                            navigator.geolocation.getCurrentPosition(
                                                                async (pos) => {
                                                                    const lat = pos.coords.latitude;
                                                                    const lng = pos.coords.longitude;
                                                                    setCustomerLocation({
                                                                        latitude: lat,
                                                                        longitude: lng,
                                                                        accuracy: pos.coords.accuracy ?? null
                                                                    });
                                                                    setSelectedAddressMeta(null);

                                                                    try {
                                                                        const res = await fetch(
                                                                            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`
                                                                        );
                                                                        if (res.ok) {
                                                                            const data = await res.json();
                                                                            if (data?.display_name) {
                                                                                setAddress(data.display_name);
                                                                            }
                                                                        }
                                                                    } catch {
                                                                        // Non-blocking: coordinates are still pinned
                                                                    }

                                                                    setLocatingCustomer(false);
                                                                    toast.success('Current GPS location pinned!');
                                                                },
                                                                (err) => {
                                                                    setLocatingCustomer(false);
                                                                    toast.error(err.code === 1
                                                                        ? 'Location permission denied. Choose a saved address or enter your address manually.'
                                                                        : 'Could not detect GPS location.');
                                                                },
                                                                { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
                                                            );
                                                        }}
                                                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#006a69] bg-[#e6f4f1] px-3 py-1.5 rounded-xl hover:bg-[#d5ece7] transition-colors cursor-pointer disabled:opacity-50"
                                                    >
                                                        <MapPin className="w-3.5 h-3.5" />
                                                        <span>{locatingCustomer ? 'Detecting GPS...' : customerLocation ? 'GPS Pinned ✓' : 'Use Current Location'}</span>
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Quick Saved Address Cards */}
                                            {savedAddresses.length > 0 && (
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
                                                    {savedAddresses.slice(0, 4).map((addr) => {
                                                        const isSelected = selectedAddressMeta?.id === addr.id;
                                                        return (
                                                            <button
                                                                key={addr.id}
                                                                type="button"
                                                                onClick={() => handleSelectSavedAddress(addr)}
                                                                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                                                    isSelected
                                                                        ? 'border-[#006a69] bg-[#e6f4f1]/60 ring-1 ring-[#006a69]/20'
                                                                        : 'border-outline-variant/40 bg-surface hover:border-[#006a69]/50'
                                                                }`}
                                                            >
                                                                <div className="flex items-center justify-between gap-2 mb-0.5">
                                                                    <span className="text-xs font-extrabold text-[#0b1c30]">{addr.label || 'Home'}</span>
                                                                    {isSelected && <span className="text-[10px] font-bold text-[#006a69]">Selected</span>}
                                                                </div>
                                                                <p className="text-[11px] text-[#3d4949] line-clamp-2">{addr.fullAddress}</p>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                            <textarea
                                                value={address}
                                                onChange={(e) => {
                                                    setAddress(e.target.value);
                                                    setSelectedAddressMeta(null);
                                                }}
                                                rows={2}
                                                className="w-full p-3.5 bg-surface border border-outline-variant/40 rounded-xl text-sm font-medium outline-none resize-none focus:ring-2 focus:ring-primary/20"
                                                placeholder="Select a saved address above or enter full doorstep address..."
                                            />
                                            {(selectedAddressMeta || customerLocation) && (
                                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                                    {selectedAddressMeta && (
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#e6f4f1] text-[#006a69]">
                                                            Address selected: {selectedAddressMeta.label || 'Saved'}
                                                        </span>
                                                    )}
                                                    {customerLocation && (
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#006c49] border border-emerald-200">
                                                            GPS pinned ({customerLocation.latitude.toFixed(5)}, {customerLocation.longitude.toFixed(5)})
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-on-surface uppercase tracking-wider mb-2">Instructions for Technician (Optional)</label>
                                            <textarea
                                                value={instructions}
                                                onChange={(e) => setInstructions(e.target.value)}
                                                rows={2}
                                                className="w-full p-3.5 bg-surface border border-outline-variant/40 rounded-xl text-sm font-medium outline-none resize-none focus:ring-2 focus:ring-primary/20"
                                                placeholder="e.g. Please ring doorbell twice, bring extra ladder..."
                                            />
                                        </div>
                                    </div>

                                    <button
                                        onClick={() => {
                                            if (!address.trim()) {
                                                toast.error('Please enter your service location address.');
                                                return;
                                            }
                                            setStep(2);
                                        }}
                                        className="w-full h-11 sm:h-13 bg-primary text-white font-bold text-sm sm:text-base rounded-xl sm:rounded-2xl hover:bg-primary/90 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-primary/20"
                                    >
                                        <span>Continue to Select Date & Time</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </button>
                                </div>
                            )}

                            {step === 2 && (
                                <div className="bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-outline-variant/30 space-y-6 shadow-xs">
                                    <h2 className="text-lg sm:text-xl font-extrabold text-on-surface">Step 2: Select Date & Time Slot</h2>

                                    <div className="space-y-4">
                                        <div>
                                            <label className="block text-xs font-bold text-on-surface uppercase tracking-wider mb-2">Service Date</label>
                                            <input
                                                type="date"
                                                value={selectedDate}
                                                onChange={(e) => setSelectedDate(e.target.value)}
                                                className="w-full p-3.5 bg-surface border border-outline-variant/40 rounded-xl text-sm font-semibold outline-none focus:ring-2 focus:ring-primary/20"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-on-surface uppercase tracking-wider mb-2">Available Time Slot</label>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                {[
                                                    '08:00 AM - 10:00 AM',
                                                    '10:00 AM - 12:00 PM',
                                                    '02:00 PM - 04:00 PM',
                                                    '04:00 PM - 06:00 PM'
                                                ].map((slot) => (
                                                    <button
                                                        key={slot}
                                                        type="button"
                                                        onClick={() => setSelectedSlot(slot)}
                                                        className={`p-3.5 rounded-xl border text-xs sm:text-sm font-bold text-center transition-all cursor-pointer ${selectedSlot === slot ? 'border-primary bg-primary/10 text-primary shadow-xs' : 'border-outline-variant/40 text-on-surface-variant hover:border-primary'}`}
                                                    >
                                                        {slot}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex gap-3 pt-2">
                                        <button
                                            onClick={() => setStep(1)}
                                            className="w-1/3 h-11 sm:h-13 border border-outline-variant/50 font-bold text-xs sm:text-sm rounded-xl sm:rounded-2xl hover:bg-surface-container transition-colors cursor-pointer text-center"
                                        >
                                            Back
                                        </button>
                                        <button
                                            onClick={() => setStep(3)}
                                            className="flex-1 h-11 sm:h-13 bg-primary text-white font-bold text-xs sm:text-sm rounded-xl sm:rounded-2xl hover:bg-primary/90 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-primary/20"
                                        >
                                            <span>Continue to Payment</span>
                                            <ArrowRight className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                            )}

                            {step === 3 && (
                                <div className="bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-outline-variant/30 space-y-6 shadow-xs">
                                    <h2 className="text-lg sm:text-xl font-extrabold text-on-surface">Step 3: Payment Method & Confirmation</h2>

                                    <div className="space-y-3">
                                        <label className={`block p-4 rounded-2xl border-2 cursor-pointer transition-all ${paymentMethod === 'cod' ? 'border-primary bg-primary/5' : 'border-outline-variant/30'}`}>
                                            <div className="flex items-center gap-3">
                                                <input
                                                    type="radio"
                                                    name="payment"
                                                    value="cod"
                                                    checked={paymentMethod === 'cod'}
                                                    onChange={() => setPaymentMethod('cod')}
                                                    className="accent-primary w-4 h-4"
                                                />
                                                <div>
                                                    <p className="font-bold text-xs sm:text-sm text-on-surface">Pay Cash After Service Completion (Recommended)</p>
                                                    <p className="text-[11px] sm:text-xs text-on-surface-variant font-medium">Pay safely directly to technician after job is finished</p>
                                                </div>
                                            </div>
                                        </label>

                                        <label className={`block p-4 rounded-2xl border-2 cursor-pointer transition-all ${paymentMethod === 'online' ? 'border-primary bg-primary/5' : 'border-outline-variant/30'}`}>
                                            <div className="flex items-center gap-3">
                                                <input
                                                    type="radio"
                                                    name="payment"
                                                    value="online"
                                                    checked={paymentMethod === 'online'}
                                                    onChange={() => setPaymentMethod('online')}
                                                    className="accent-primary w-4 h-4"
                                                />
                                                <div>
                                                    <p className="font-bold text-xs sm:text-sm text-on-surface">Prepay Online (Credit/Debit Card, Netbanking)</p>
                                                    <p className="text-[11px] sm:text-xs text-on-surface-variant font-medium">Instant confirmation with 100% refund guarantee</p>
                                                </div>
                                            </div>
                                        </label>
                                    </div>

                                    <div className="flex gap-3 pt-2">
                                        <button
                                            onClick={() => setStep(2)}
                                            className="w-1/3 h-11 sm:h-13 border border-outline-variant/50 font-bold text-xs sm:text-sm rounded-xl sm:rounded-2xl hover:bg-surface-container transition-colors cursor-pointer text-center"
                                        >
                                            Back
                                        </button>
                                        <button
                                            onClick={handleCreateBooking}
                                            disabled={submitting}
                                            className="flex-1 h-11 sm:h-13 bg-primary text-white font-extrabold text-xs sm:text-sm rounded-xl sm:rounded-2xl hover:bg-primary/90 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-primary/25 disabled:opacity-50"
                                        >
                                            {submitting ? (
                                                <div className="spinner-ring w-5 h-5 border-2" />
                                            ) : (
                                                'Confirm Booking Now 🎉'
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* ORDER SUMMARY SIDEBAR */}
                        <div className="lg:col-span-4 w-full">
                            <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 border border-outline-variant/30 shadow-md space-y-5 lg:sticky lg:top-24">
                                <h3 className="font-extrabold text-sm sm:text-base text-on-surface border-b border-outline-variant/20 pb-3">Booking Summary</h3>

                                <div className="space-y-3 text-xs font-medium text-on-surface-variant">
                                    <div className="flex justify-between items-center">
                                        <span>Professional:</span>
                                        <span className="font-bold text-on-surface">{provider?.name}</span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span>Date & Slot:</span>
                                        <span className="font-bold text-on-surface text-right truncate max-w-[60%]">{selectedDate}, {selectedSlot}</span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2">
                                        <span className="shrink-0">Location:</span>
                                        <span className="font-bold text-on-surface text-right truncate max-w-[60%]">{address}</span>
                                    </div>

                                    <div className="border-t border-outline-variant/20 pt-3 space-y-2">
                                        <div className="flex justify-between">
                                            <span>Technician Visiting Fare</span>
                                            <span className="font-bold text-on-surface">{formatCurrency(price)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>Safety & Inspection Fee</span>
                                            <span className="font-bold text-on-surface">{formatCurrency(safetyFee)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>Taxes & GST (18%)</span>
                                            <span className="font-bold text-on-surface">{formatCurrency(tax)}</span>
                                        </div>
                                    </div>

                                    <div className="border-t border-outline-variant/30 pt-3 pb-1 flex justify-between items-center">
                                        <span className="font-extrabold text-sm sm:text-base text-on-surface">Total Payable</span>
                                        <span className="text-xl sm:text-2xl font-black text-primary shrink-0">{formatCurrency(totalPrice)}</span>
                                    </div>
                                </div>

                                <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/20 text-xs text-on-surface-variant space-y-1">
                                    <div className="flex items-center gap-1.5 font-bold text-primary">
                                        <ShieldCheck className="w-4 h-4 shrink-0" /> ServiceHub Promise
                                    </div>
                                    <p className="text-[11px] leading-relaxed">
                                        30-day post-service warranty with free revisit guarantee.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                    </>
                    )}
                </main>

                <AddressSelectorModal
                    isOpen={addressModalOpen}
                    onClose={() => setAddressModalOpen(false)}
                    userId={currentUser?.uid}
                    savedAddresses={savedAddresses}
                    selectedAddressId={selectedAddressMeta?.id}
                    onSelectAddress={handleSelectSavedAddress}
                    defaultContactName={userProfile?.fullName || userProfile?.name || currentUser?.displayName || ''}
                    defaultContactPhone={userProfile?.phone || ''}
                />

                <Footer />
            </div>
        </PageTransition>
    );
};

export default BookingCheckout;
