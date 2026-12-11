import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AlertTriangle, Crosshair, MapPin } from 'lucide-react';

const createProviderScooterIcon = () =>
    L.divIcon({
        className: 'servicehub-provider-marker',
        html: `
            <div style="width:42px;height:42px;border-radius:50%;background:#006a69;border:3px solid #ffffff;box-shadow:0 4px 14px rgba(0,106,105,0.5);display:flex;align-items:center;justify-content:center;">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="5.5" cy="17.5" r="2.5"/>
                    <circle cx="18.5" cy="17.5" r="2.5"/>
                    <path d="M15 6h3l2 5h-5"/>
                    <path d="M8 17.5h6.5l2-6.5H11l-2 4H6"/>
                </svg>
            </div>
        `,
        iconSize: [42, 42],
        iconAnchor: [21, 21],
        popupAnchor: [0, -22]
    });

const createCustomerPinIcon = () =>
    L.divIcon({
        className: 'servicehub-customer-marker',
        html: `
            <div style="width:36px;height:36px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#006c49;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(0,108,73,0.45);display:flex;align-items:center;justify-content:center;">
                <div style="width:10px;height:10px;border-radius:50%;background:#ffffff;transform:rotate(45deg);"></div>
            </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -34]
    });

/**
 * Reusable Leaflet + OpenStreetMap live-tracking component.
 * Renders fixed customer destination, moving provider scooter marker,
 * and actual road route polyline without flickering on GPS updates.
 */
const LiveTrackingMap = ({
    customerLocation,
    customerAddress,
    providerLocation,
    providerName = 'Service Provider',
    routeCoordinates = null,
    onResolvedCustomerLocation
}) => {
    const mapContainerRef = useRef(null);
    const mapInstanceRef = useRef(null);
    const providerMarkerRef = useRef(null);
    const customerMarkerRef = useRef(null);
    const routeLineRef = useRef(null);
    const geocodedAddressRef = useRef('');
    const hasFittedBoundsRef = useRef(false);

    const [geocodedCustomerLoc, setGeocodedCustomerLoc] = useState(null);
    const [tileError, setTileError] = useState(false);

    const hasExplicitCustomerLoc =
        customerLocation &&
        typeof customerLocation.latitude === 'number' &&
        typeof customerLocation.longitude === 'number';
    const resolvedCustomerLoc = hasExplicitCustomerLoc ? customerLocation : geocodedCustomerLoc;

    const initialCenterRef = useRef([
        providerLocation?.latitude ?? resolvedCustomerLoc?.latitude ?? 12.9141,
        providerLocation?.longitude ?? resolvedCustomerLoc?.longitude ?? 74.856
    ]);

    // Initialize Leaflet map with OpenStreetMap tiles
    useEffect(() => {
        const container = mapContainerRef.current;
        if (!container || mapInstanceRef.current) return;

        const [initialLat, initialLng] = initialCenterRef.current;

        const map = L.map(container, {
            center: [initialLat, initialLng],
            zoom: 14,
            zoomControl: true
        });

        const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 19
        });

        tileLayer.on('tileerror', () => setTileError(true));
        tileLayer.on('tileload', () => setTileError(false));

        tileLayer.addTo(map);
        mapInstanceRef.current = map;

        const resizeTimer = setTimeout(() => map.invalidateSize(), 150);
        let resizeObserver = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => map.invalidateSize());
            resizeObserver.observe(container);
        }

        return () => {
            clearTimeout(resizeTimer);
            if (resizeObserver) resizeObserver.disconnect();
            map.remove();
            mapInstanceRef.current = null;
            providerMarkerRef.current = null;
            customerMarkerRef.current = null;
            routeLineRef.current = null;
            hasFittedBoundsRef.current = false;
        };
    }, []);

    // Optional free OpenStreetMap Nominatim geocoding if customer coordinates weren't pinned at checkout
    useEffect(() => {
        if (resolvedCustomerLoc?.latitude && resolvedCustomerLoc?.longitude) return;
        if (!customerAddress || geocodedAddressRef.current === customerAddress) return;

        geocodedAddressRef.current = customerAddress;
        const controller = new AbortController();

        fetch(
            `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(customerAddress)}`,
            { signal: controller.signal }
        )
            .then((res) => (res.ok ? res.json() : []))
            .then((results) => {
                const first = results?.[0];
                if (first?.lat && first?.lon) {
                    const coords = {
                        latitude: parseFloat(first.lat),
                        longitude: parseFloat(first.lon)
                    };
                    if (!Number.isNaN(coords.latitude) && !Number.isNaN(coords.longitude)) {
                        setGeocodedCustomerLoc(coords);
                        if (onResolvedCustomerLocation) {
                            onResolvedCustomerLocation(coords);
                        }
                    }
                }
            })
            .catch(() => {});

        return () => controller.abort();
    }, [customerAddress, resolvedCustomerLoc, onResolvedCustomerLocation]);

    const handleRecenter = () => {
        const map = mapInstanceRef.current;
        if (!map) return;
        const hasProv = Number.isFinite(providerLocation?.latitude) && Number.isFinite(providerLocation?.longitude);
        const hasCust = Number.isFinite(resolvedCustomerLoc?.latitude) && Number.isFinite(resolvedCustomerLoc?.longitude);
        if (hasProv && hasCust) {
            const bounds = L.latLngBounds([
                [providerLocation.latitude, providerLocation.longitude],
                [resolvedCustomerLoc.latitude, resolvedCustomerLoc.longitude]
            ]);
            map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16 });
        } else if (hasProv) {
            map.setView([providerLocation.latitude, providerLocation.longitude], 15, { animate: true });
        } else if (hasCust) {
            map.setView([resolvedCustomerLoc.latitude, resolvedCustomerLoc.longitude], 15, { animate: true });
        }
    };

    // Update markers and road route polyline without unnecessary zooming/flickering
    useEffect(() => {
        const map = mapInstanceRef.current;
        if (!map) return;

        const hasProvider =
            providerLocation &&
            typeof providerLocation.latitude === 'number' &&
            typeof providerLocation.longitude === 'number';
        const hasCustomer =
            resolvedCustomerLoc &&
            typeof resolvedCustomerLoc.latitude === 'number' &&
            typeof resolvedCustomerLoc.longitude === 'number';

        if (hasProvider) {
            const latLng = [providerLocation.latitude, providerLocation.longitude];
            if (!providerMarkerRef.current) {
                providerMarkerRef.current = L.marker(latLng, {
                    icon: createProviderScooterIcon(),
                    zIndexOffset: 200
                })
                    .bindPopup(`<strong>${providerName}</strong><br/>Live Location`)
                    .addTo(map);
            } else {
                providerMarkerRef.current.setLatLng(latLng);
            }
        } else if (providerMarkerRef.current) {
            providerMarkerRef.current.remove();
            providerMarkerRef.current = null;
        }

        if (hasCustomer) {
            const latLng = [resolvedCustomerLoc.latitude, resolvedCustomerLoc.longitude];
            if (!customerMarkerRef.current) {
                customerMarkerRef.current = L.marker(latLng, {
                    icon: createCustomerPinIcon(),
                    zIndexOffset: 100
                })
                    .bindPopup(`<strong>Destination</strong><br/>${customerAddress || 'Service Location'}`)
                    .addTo(map);
            } else {
                customerMarkerRef.current.setLatLng(latLng);
            }
        } else if (customerMarkerRef.current) {
            customerMarkerRef.current.remove();
            customerMarkerRef.current = null;
        }

        // Road route polyline (only when real road route coordinates are available)
        if (routeLineRef.current) {
            routeLineRef.current.remove();
            routeLineRef.current = null;
        }

        if (Array.isArray(routeCoordinates) && routeCoordinates.length > 1) {
            routeLineRef.current = L.polyline(routeCoordinates, {
                color: '#006a69',
                weight: 5,
                opacity: 0.9
            }).addTo(map);
        }

        // Fit bounds once on initial render so subsequent GPS updates don't cause zoom flicker
        if (!hasFittedBoundsRef.current) {
            if (hasProvider && hasCustomer) {
                const bounds = L.latLngBounds([
                    [providerLocation.latitude, providerLocation.longitude],
                    [resolvedCustomerLoc.latitude, resolvedCustomerLoc.longitude]
                ]);
                map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16 });
                hasFittedBoundsRef.current = true;
            } else if (hasProvider) {
                map.setView([providerLocation.latitude, providerLocation.longitude], 15);
                hasFittedBoundsRef.current = true;
            } else if (hasCustomer) {
                map.setView([resolvedCustomerLoc.latitude, resolvedCustomerLoc.longitude], 15);
                hasFittedBoundsRef.current = true;
            }
        }
    }, [providerLocation, resolvedCustomerLoc, routeCoordinates, providerName, customerAddress]);

    return (
        <div className="relative w-full h-[300px] sm:h-[360px] lg:h-[400px] rounded-2xl overflow-hidden border border-outline-variant/30 bg-[#e6f4f1]/40">
            <div ref={mapContainerRef} className="w-full h-full z-0" style={{ minHeight: '300px' }} />

            <button
                type="button"
                onClick={handleRecenter}
                title="Recenter map"
                className="absolute top-3 right-3 bg-white/95 hover:bg-white text-[#006a69] p-2 rounded-xl border border-[#006a69]/20 shadow-sm z-[400] cursor-pointer transition-colors"
            >
                <Crosshair className="w-4 h-4" />
            </button>

            {tileError && (
                <div className="absolute top-3 left-3 right-14 sm:right-auto bg-amber-50/95 backdrop-blur-xs px-3 py-2 rounded-xl border border-amber-200 shadow-sm flex items-center gap-2 text-xs font-semibold text-amber-900 z-[400]">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>OpenStreetMap tiles are currently unreachable. GPS coordinates remain live.</span>
                </div>
            )}

            {!providerLocation?.latitude && (
                <div className="absolute bottom-8 left-3 right-3 sm:right-auto bg-white/95 backdrop-blur-xs px-3.5 py-2 rounded-xl border border-[#006a69]/20 shadow-sm flex items-center gap-2 text-xs font-semibold text-[#0b1c30] z-[400]">
                    <MapPin className="w-4 h-4 text-[#006a69] shrink-0" />
                    <span>Waiting for provider&apos;s GPS signal...</span>
                </div>
            )}
        </div>
    );
};

export default LiveTrackingMap;
