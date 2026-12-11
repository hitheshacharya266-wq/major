import { useState, useRef, useEffect, useCallback } from 'react';
import { auth } from '../firebase/config';
import { upsertBookingTracking, stopBookingTracking } from '../firebase/firestoreService';
import { calculateDistanceMeters } from '../utils/helpers';

const MIN_UPDATE_INTERVAL_MS = 6000;
const HEARTBEAT_INTERVAL_MS = 10000;
const MIN_DISTANCE_METERS = 15;
const MAX_ACCEPTABLE_ACCURACY_METERS = 200;

const isValidGpsFix = (coords) => {
    if (!coords) return false;
    const { latitude, longitude, accuracy } = coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return false;
    }
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        return false;
    }
    if (latitude === 0 && longitude === 0) return false;
    if (typeof accuracy === 'number' && accuracy > MAX_ACCEPTABLE_ACCURACY_METERS) {
        return false;
    }
    return true;
};

const formatGeolocationError = (err) => {
    if (!err) return 'Unable to retrieve your location.';
    switch (err.code) {
        case 1:
            return 'Location access is required to enable live tracking. Please enable location permissions in your browser and try again.';
        case 2:
            return 'GPS signal is currently unavailable. Please check your device location settings.';
        case 3:
            return 'Location request timed out. Please ensure GPS is enabled and try again.';
        default:
            return err.message || 'Failed to access device location.';
    }
};

const formatFirestoreTrackingError = (err) => {
    const code = err?.code || '';
    if (code === 'permission-denied') {
        return 'Firestore permission denied for tracking. Ensure updated firestore.rules are deployed and you are signed in as the assigned provider.';
    }
    if (code === 'unauthenticated') {
        return 'Authentication required. Please sign in again to share your live location.';
    }
    if (code === 'unavailable') {
        return 'Network unavailable while syncing location to Firestore.';
    }
    if (code === 'invalid-argument') {
        return 'Invalid GPS or booking data rejected by Firestore.';
    }
    return err?.message || 'Failed to sync live location to Firestore.';
};

/**
 * Real-time browser geolocation tracking hook for service providers.
 * Never tracks automatically; only starts when explicitly invoked via startTracking().
 */
export const useProviderLocationTracking = () => {
    const [activeBookingId, setActiveBookingId] = useState(null);
    const [trackingState, setTrackingState] = useState('idle'); // 'idle' | 'requesting' | 'active' | 'error'
    const [trackingError, setTrackingError] = useState(null);
    const [permissionDenied, setPermissionDenied] = useState(false);
    const [lastPosition, setLastPosition] = useState(null);
    const [lastSyncedAt, setLastSyncedAt] = useState(null);
    const [isOffline, setIsOffline] = useState(
        typeof navigator !== 'undefined' ? !navigator.onLine : false
    );

    const watchIdRef = useRef(null);
    const activeBookingRef = useRef(null);
    const lastSentRef = useRef({ timestamp: 0, latitude: null, longitude: null });

    const clearWatcher = useCallback(() => {
        if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.clearWatch(watchIdRef.current);
            watchIdRef.current = null;
        }
    }, []);

    const pushLocationToFirestore = useCallback(async (booking, coords, status = 'active') => {
        if (!booking?.id || !booking?.providerId || !booking?.userId) {
            return { ok: false, error: 'Missing booking, provider, or customer ID for tracking.' };
        }
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setIsOffline(true);
            return { ok: false, error: 'Device is offline. Waiting for network connection.' };
        }

        const currentUid = auth?.currentUser?.uid;
        if (!currentUid) {
            const msg = 'You must be signed in to share your live location.';
            setTrackingError(msg);
            return { ok: false, code: 'unauthenticated', error: msg };
        }

        try {
            await upsertBookingTracking(booking.id, {
                providerId: currentUid,
                customerId: booking.userId,
                latitude: coords.latitude,
                longitude: coords.longitude,
                accuracy: coords.accuracy ?? null,
                heading: coords.heading ?? null,
                speed: coords.speed ?? null,
                trackingStatus: status
            });

            lastSentRef.current = {
                timestamp: Date.now(),
                latitude: coords.latitude,
                longitude: coords.longitude
            };
            setLastSyncedAt(new Date());
            setLastPosition({
                latitude: coords.latitude,
                longitude: coords.longitude,
                accuracy: coords.accuracy ?? null
            });
            setTrackingError(null);
            return { ok: true };
        } catch (err) {
            const msg = formatFirestoreTrackingError(err);
            console.error('[Tracking] Firestore write error:', err?.code || err, err);
            setTrackingError(msg);
            return { ok: false, code: err?.code, error: msg };
        }
    }, []);

    const stopTracking = useCallback(async ({ persistStop = true } = {}) => {
        const current = activeBookingRef.current;
        clearWatcher();
        activeBookingRef.current = null;
        lastSentRef.current = { timestamp: 0, latitude: null, longitude: null };
        setActiveBookingId(null);
        setTrackingState('idle');
        setTrackingError(null);

        if (persistStop && current?.id && current?.providerId && current?.userId) {
            try {
                await stopBookingTracking(current.id, current.providerId, current.userId);
            } catch (err) {
                console.warn('[Tracking] Failed to mark tracking stopped in Firestore:', err);
            }
        }
    }, [clearWatcher]);

    const startTracking = useCallback(async (booking) => {
        if (!booking?.id || !booking?.providerId || !booking?.userId) {
            return { ok: false, error: 'Invalid booking details for live tracking.' };
        }
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            const msg = 'Geolocation is not supported by your browser.';
            setTrackingState('error');
            setTrackingError(msg);
            return { ok: false, error: msg };
        }

        clearWatcher();
        setTrackingState('requesting');
        setTrackingError(null);
        setPermissionDenied(false);

        const initialFix = await new Promise((resolve) => {
            navigator.geolocation.getCurrentPosition(
                (pos) => resolve({ ok: true, position: pos }),
                (err) => resolve({ ok: false, error: err }),
                {
                    enableHighAccuracy: true,
                    timeout: 15000,
                    maximumAge: 5000
                }
            );
        });

        if (!initialFix.ok) {
            const denied = initialFix.error?.code === 1;
            const msg = formatGeolocationError(initialFix.error);
            setPermissionDenied(denied);
            setTrackingState('error');
            setTrackingError(msg);
            return { ok: false, permissionDenied: denied, error: msg };
        }

        const { coords } = initialFix.position;
        if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
            const msg = 'Received invalid GPS coordinates from device.';
            setTrackingState('error');
            setTrackingError(msg);
            return { ok: false, error: msg };
        }

        // Verify initial Firestore write succeeds BEFORE marking tracking active
        const firstSync = await pushLocationToFirestore(booking, coords, 'active');
        if (!firstSync.ok) {
            setActiveBookingId(null);
            activeBookingRef.current = null;
            setTrackingState('error');
            setTrackingError(firstSync.error);
            return { ok: false, code: firstSync.code, error: firstSync.error };
        }

        activeBookingRef.current = booking;
        setActiveBookingId(booking.id);
        setTrackingState('active');

        watchIdRef.current = navigator.geolocation.watchPosition(
            (pos) => {
                const active = activeBookingRef.current;
                if (!active) return;
                if (!isValidGpsFix(pos.coords)) return;

                const now = Date.now();
                const elapsed = now - lastSentRef.current.timestamp;
                const moved = calculateDistanceMeters(
                    lastSentRef.current.latitude,
                    lastSentRef.current.longitude,
                    pos.coords.latitude,
                    pos.coords.longitude
                );

                const shouldSend =
                    (elapsed >= MIN_UPDATE_INTERVAL_MS && moved >= MIN_DISTANCE_METERS) ||
                    elapsed >= HEARTBEAT_INTERVAL_MS;

                if (shouldSend) {
                    pushLocationToFirestore(active, pos.coords, 'active').then((res) => {
                        if (!res.ok && res.code === 'permission-denied') {
                            clearWatcher();
                            activeBookingRef.current = null;
                            setActiveBookingId(null);
                            setTrackingState('error');
                        }
                    });
                }
            },
            (err) => {
                const denied = err?.code === 1;
                const msg = formatGeolocationError(err);
                setPermissionDenied(denied);
                setTrackingError(msg);
                if (denied) {
                    stopTracking({ persistStop: true });
                }
            },
            {
                enableHighAccuracy: true,
                maximumAge: 5000,
                timeout: 15000
            }
        );

        return { ok: true, position: initialFix.position };
    }, [clearWatcher, pushLocationToFirestore, stopTracking]);

    useEffect(() => {
        const handleOnline = () => {
            setIsOffline(false);
            if (activeBookingRef.current && navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(
                    (pos) => {
                        if (activeBookingRef.current && isValidGpsFix(pos.coords)) {
                            pushLocationToFirestore(activeBookingRef.current, pos.coords, 'active');
                        }
                    },
                    () => {},
                    { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
                );
            }
        };
        const handleOffline = () => setIsOffline(true);

        const handleVisibilityChange = () => {
            if (
                document.visibilityState === 'visible' &&
                activeBookingRef.current &&
                navigator.geolocation &&
                Date.now() - lastSentRef.current.timestamp > HEARTBEAT_INTERVAL_MS
            ) {
                navigator.geolocation.getCurrentPosition(
                    (pos) => {
                        if (activeBookingRef.current && isValidGpsFix(pos.coords)) {
                            pushLocationToFirestore(activeBookingRef.current, pos.coords, 'active');
                        }
                    },
                    () => {},
                    { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
                );
            }
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [pushLocationToFirestore]);

    useEffect(() => {
        return () => {
            clearWatcher();
        };
    }, [clearWatcher]);

    return {
        activeBookingId,
        trackingState,
        trackingError,
        permissionDenied,
        lastPosition,
        lastSyncedAt,
        isOffline,
        startTracking,
        stopTracking
    };
};

export default useProviderLocationTracking;
