import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const createPinIcon = () =>
    L.divIcon({
        className: 'servicehub-address-pin',
        html: `
            <div style="width:36px;height:36px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#006a69;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(0,106,105,0.45);display:flex;align-items:center;justify-content:center;">
                <div style="width:10px;height:10px;border-radius:50%;background:#ffffff;transform:rotate(45deg);"></div>
            </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 36]
    });

/**
 * Interactive Leaflet map for picking and adjusting a service destination pin.
 * Supports clicking on the map or dragging the marker to refine coordinates.
 */
const AddressPickerMap = ({ latitude, longitude, onLocationChange }) => {
    const containerRef = useRef(null);
    const mapRef = useRef(null);
    const markerRef = useRef(null);
    const onChangeRef = useRef(onLocationChange);

    useEffect(() => {
        onChangeRef.current = onLocationChange;
    }, [onLocationChange]);

    const hasCoords = Number.isFinite(latitude) && Number.isFinite(longitude);
    const initialCenterRef = useRef([
        hasCoords ? latitude : 12.9141,
        hasCoords ? longitude : 74.856
    ]);
    const initialZoomRef = useRef(hasCoords ? 16 : 13);

    useEffect(() => {
        const container = containerRef.current;
        if (!container || mapRef.current) return;

        const [initLat, initLng] = initialCenterRef.current;
        const map = L.map(container, {
            center: [initLat, initLng],
            zoom: initialZoomRef.current,
            zoomControl: true
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 19
        }).addTo(map);

        map.on('click', (e) => {
            if (onChangeRef.current) {
                onChangeRef.current(e.latlng.lat, e.latlng.lng);
            }
        });

        mapRef.current = map;

        const timer = setTimeout(() => map.invalidateSize(), 150);
        let resizeObserver = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => map.invalidateSize());
            resizeObserver.observe(container);
        }

        return () => {
            clearTimeout(timer);
            if (resizeObserver) resizeObserver.disconnect();
            map.remove();
            mapRef.current = null;
            markerRef.current = null;
        };
    }, []);

    useEffect(() => {
        const map = mapRef.current;
        if (!map || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

        const latLng = [latitude, longitude];
        if (!markerRef.current) {
            const marker = L.marker(latLng, {
                icon: createPinIcon(),
                draggable: true
            }).addTo(map);

            marker.on('dragend', () => {
                const pos = marker.getLatLng();
                if (onChangeRef.current) {
                    onChangeRef.current(pos.lat, pos.lng);
                }
            });
            markerRef.current = marker;
        } else {
            markerRef.current.setLatLng(latLng);
        }

        map.setView(latLng, Math.max(map.getZoom(), 16), { animate: true });
    }, [latitude, longitude]);

    return (
        <div className="relative w-full h-[220px] sm:h-[260px] rounded-2xl overflow-hidden border border-outline-variant/40 bg-[#e6f4f1]/40">
            <div ref={containerRef} className="w-full h-full z-0" style={{ minHeight: '220px' }} />
            <div className="absolute top-2.5 left-2.5 right-2.5 sm:right-auto bg-white/95 backdrop-blur-xs px-3 py-1.5 rounded-xl border border-[#006a69]/20 shadow-xs text-[11px] font-semibold text-[#0b1c30] z-[400] pointer-events-none">
                Tap map or drag pin to adjust exact service location
            </div>
        </div>
    );
};

export default AddressPickerMap;
