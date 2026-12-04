import { useState } from 'react';
import {
    Briefcase,
    Check,
    Crosshair,
    Edit3,
    Home,
    MapPin,
    Navigation,
    Plus,
    Search,
    Trash2,
    X
} from 'lucide-react';
import toast from 'react-hot-toast';
import AddressPickerMap from './AddressPickerMap';
import { deleteUserAddress, saveUserAddress } from '../firebase/firestoreService';

const LABEL_OPTIONS = [
    { id: 'Home', icon: Home },
    { id: 'Work', icon: Briefcase },
    { id: 'Other', icon: MapPin }
];

const getLabelIcon = (label) => {
    const match = LABEL_OPTIONS.find((l) => l.id === label);
    return match ? match.icon : MapPin;
};

/**
 * Saved Address Selection & Add/Edit Address Modal inspired by local delivery apps.
 * Allows selecting saved addresses, using current GPS location, searching addresses,
 * and adjusting the destination pin on an interactive Leaflet + OpenStreetMap map.
 */
const AddressSelectorModal = ({
    isOpen,
    onClose,
    userId,
    savedAddresses = [],
    selectedAddressId,
    onSelectAddress,
    defaultContactName = '',
    defaultContactPhone = ''
}) => {
    const [mode, setMode] = useState('list'); // 'list' | 'form'
    const [editingId, setEditingId] = useState(null);
    const [label, setLabel] = useState('Home');
    const [fullAddress, setFullAddress] = useState('');
    const [landmark, setLandmark] = useState('');
    const [contactName, setContactName] = useState(defaultContactName);
    const [contactPhone, setContactPhone] = useState(defaultContactPhone);
    const [latitude, setLatitude] = useState(null);
    const [longitude, setLongitude] = useState(null);

    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [locating, setLocating] = useState(false);
    const [gpsNotice, setGpsNotice] = useState('');
    const [saveError, setSaveError] = useState('');
    const [saving, setSaving] = useState(false);

    if (!isOpen) return null;

    const resetForm = () => {
        setEditingId(null);
        setLabel('Home');
        setFullAddress('');
        setLandmark('');
        setContactName(defaultContactName);
        setContactPhone(defaultContactPhone);
        setLatitude(null);
        setLongitude(null);
        setSearchQuery('');
        setSearchResults([]);
        setGpsNotice('');
        setSaveError('');
    };

    const openAddForm = () => {
        resetForm();
        setMode('form');
    };

    const openEditForm = (addr) => {
        setEditingId(addr.id);
        setLabel(addr.label || 'Home');
        setFullAddress(addr.fullAddress || '');
        setLandmark(addr.landmark || '');
        setContactName(addr.contactName || defaultContactName);
        setContactPhone(addr.contactPhone || defaultContactPhone);
        setLatitude(Number.isFinite(addr.latitude) ? addr.latitude : null);
        setLongitude(Number.isFinite(addr.longitude) ? addr.longitude : null);
        setSearchQuery('');
        setSearchResults([]);
        setGpsNotice('');
        setMode('form');
    };

    const reverseGeocode = async (lat, lng) => {
        try {
            const res = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`
            );
            if (!res.ok) return null;
            const data = await res.json();
            return data?.display_name || null;
        } catch {
            return null;
        }
    };

    const handleUseCurrentLocation = () => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            setGpsNotice('Geolocation is not supported by this browser. Search or tap on the map to pin your address.');
            return;
        }
        setLocating(true);
        setGpsNotice('');

        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                const lat = pos.coords.latitude;
                const lng = pos.coords.longitude;
                setLatitude(lat);
                setLongitude(lng);

                const readable = await reverseGeocode(lat, lng);
                if (readable) {
                    setFullAddress(readable);
                }
                setMode('form');
                setLocating(false);
                toast.success('Current GPS location detected. Adjust pin or save address.');
            },
            (err) => {
                setLocating(false);
                const msg =
                    err?.code === 1
                        ? 'Location permission is required for automatic GPS detection. You can choose a saved address, search, or pin your location manually on the map.'
                        : 'Unable to detect your GPS location right now. Please search or pin your address on the map.';
                setGpsNotice(msg);
                toast.error(err?.code === 1 ? 'Location permission denied' : 'GPS unavailable');
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
        );
    };

    const handleSearchAddress = async (e) => {
        e.preventDefault();
        const q = searchQuery.trim();
        if (!q) return;

        setSearching(true);
        try {
            const res = await fetch(
                `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`
            );
            const results = res.ok ? await res.json() : [];
            setSearchResults(Array.isArray(results) ? results : []);
            if (!results || results.length === 0) {
                toast('No matching places found. Try a nearby landmark or tap the map.');
            }
        } catch {
            toast.error('Address search is temporarily unavailable.');
        } finally {
            setSearching(false);
        }
    };

    const handlePickSearchResult = (item) => {
        const lat = parseFloat(item.lat);
        const lng = parseFloat(item.lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
            setLatitude(lat);
            setLongitude(lng);
            setFullAddress(item.display_name || searchQuery);
            setSearchResults([]);
        }
    };

    const handleMapPinChange = async (lat, lng) => {
        setLatitude(lat);
        setLongitude(lng);
        if (!fullAddress.trim()) {
            const readable = await reverseGeocode(lat, lng);
            if (readable) setFullAddress(readable);
        }
    };

    const handleSaveAddress = async (e) => {
        e.preventDefault();
        if (saving) return;
        setSaveError('');

        if (!fullAddress.trim()) {
            const msg = 'Please enter the full service address.';
            setSaveError(msg);
            toast.error(msg);
            return;
        }
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
            const msg = 'Please pin your location on the map or use Current Location so GPS tracking can reach you.';
            setSaveError(msg);
            toast.error(msg);
            return;
        }

        setSaving(true);
        try {
            const savedId = await saveUserAddress(
                userId,
                {
                    label,
                    fullAddress: fullAddress.trim(),
                    landmark: landmark.trim(),
                    latitude,
                    longitude,
                    contactName: contactName.trim(),
                    contactPhone: contactPhone.trim()
                },
                editingId
            );

            const selectedObj = {
                id: savedId,
                label,
                fullAddress: fullAddress.trim(),
                landmark: landmark.trim(),
                latitude,
                longitude,
                contactName: contactName.trim(),
                contactPhone: contactPhone.trim()
            };

            onSelectAddress(selectedObj);
            toast.success(editingId ? 'Address updated & selected!' : 'Address saved & selected!');
            setMode('list');
            onClose();
        } catch (err) {
            const msg =
                err?.code === 'permission-denied'
                    ? 'Permission denied saving address. Ensure updated firestore.rules are deployed.'
                    : (err?.message || 'Failed to save address.');
            setSaveError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (addrId) => {
        try {
            await deleteUserAddress(userId, addrId);
            toast.success('Address removed');
        } catch {
            toast.error('Could not delete address');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
            <div className="bg-[#f8f9ff] w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl border border-outline-variant/30 shadow-2xl flex flex-col overflow-hidden">
                {/* Modal Header */}
                <div className="bg-white px-5 py-4 border-b border-outline-variant/25 flex items-center justify-between gap-3 shrink-0">
                    <div>
                        <h3 className="text-base sm:text-lg font-black text-[#0b1c30]">
                            {mode === 'list' ? 'Select Service Location' : editingId ? 'Edit Saved Address' : 'Add New Address'}
                        </h3>
                        <p className="text-xs text-[#3d4949]">
                            {mode === 'list'
                                ? 'Choose a saved address or pin your current GPS location'
                                : 'Confirm your exact destination pin for live provider tracking'}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-9 h-9 rounded-full hover:bg-surface-container flex items-center justify-center text-[#3d4949] cursor-pointer"
                        aria-label="Close address selector"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Scrollable Body */}
                <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
                    {gpsNotice && (
                        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs font-medium text-amber-900">
                            {gpsNotice}
                        </div>
                    )}

                    {mode === 'list' ? (
                        <>
                            {/* Primary Actions: Use Current Location + Add Address */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <button
                                    type="button"
                                    disabled={locating}
                                    onClick={handleUseCurrentLocation}
                                    className="w-full py-3.5 px-4 bg-[#e6f4f1] hover:bg-[#d5ece7] border border-[#006a69]/25 rounded-2xl flex items-center gap-3 text-left transition-colors cursor-pointer disabled:opacity-60"
                                >
                                    <div className="w-9 h-9 rounded-xl bg-[#006a69] text-white flex items-center justify-center shrink-0">
                                        <Crosshair className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs sm:text-sm font-extrabold text-[#006a69]">
                                            {locating ? 'Detecting GPS...' : 'Use Current Location'}
                                        </p>
                                        <p className="text-[11px] text-[#3d4949] truncate">Detect via device GPS</p>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    onClick={openAddForm}
                                    className="w-full py-3.5 px-4 bg-white hover:bg-surface-container-low border border-outline-variant/40 rounded-2xl flex items-center gap-3 text-left transition-colors cursor-pointer"
                                >
                                    <div className="w-9 h-9 rounded-xl bg-[#006c49]/10 text-[#006c49] flex items-center justify-center shrink-0">
                                        <Plus className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs sm:text-sm font-extrabold text-[#0b1c30]">Add Address</p>
                                        <p className="text-[11px] text-[#3d4949] truncate">Search or pin on map</p>
                                    </div>
                                </button>
                            </div>

                            {/* Saved Addresses List */}
                            <div className="space-y-2.5 pt-1">
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#3d4949]">
                                    Saved Addresses ({savedAddresses.length})
                                </p>

                                {savedAddresses.length === 0 ? (
                                    <div className="bg-white rounded-2xl p-6 border border-outline-variant/30 text-center space-y-2">
                                        <MapPin className="w-7 h-7 text-[#006a69] mx-auto" />
                                        <p className="text-sm font-bold text-[#0b1c30]">No saved addresses yet</p>
                                        <p className="text-xs text-[#3d4949]">
                                            Tap &quot;Use Current Location&quot; or &quot;Add Address&quot; to pin your service location.
                                        </p>
                                    </div>
                                ) : (
                                    savedAddresses.map((addr) => {
                                        const IconComp = getLabelIcon(addr.label);
                                        const isSelected = selectedAddressId === addr.id;
                                        return (
                                            <div
                                                key={addr.id}
                                                className={`bg-white rounded-2xl p-4 border transition-all flex items-start justify-between gap-3 ${
                                                    isSelected
                                                        ? 'border-[#006a69] ring-2 ring-[#006a69]/15'
                                                        : 'border-outline-variant/30 hover:border-[#006a69]/50'
                                                }`}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        onSelectAddress(addr);
                                                        onClose();
                                                    }}
                                                    className="flex items-start gap-3 text-left flex-1 min-w-0 cursor-pointer"
                                                >
                                                    <div className="w-9 h-9 rounded-xl bg-[#e6f4f1] text-[#006a69] flex items-center justify-center shrink-0 mt-0.5">
                                                        <IconComp className="w-4 h-4" />
                                                    </div>
                                                    <div className="min-w-0 flex-1 space-y-1">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs sm:text-sm font-extrabold text-[#0b1c30]">
                                                                {addr.label || 'Home'}
                                                            </span>
                                                            {isSelected && (
                                                                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#e6f4f1] text-[#006a69] flex items-center gap-1">
                                                                    <Check className="w-3 h-3" /> Selected
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-xs text-[#3d4949] leading-relaxed">
                                                            {addr.fullAddress}
                                                        </p>
                                                        {addr.landmark && (
                                                            <p className="text-[11px] text-[#6d7a79]">
                                                                Landmark: {addr.landmark}
                                                            </p>
                                                        )}
                                                        {(addr.contactName || addr.contactPhone) && (
                                                            <p className="text-[11px] font-semibold text-[#0b1c30]">
                                                                {[addr.contactName, addr.contactPhone].filter(Boolean).join(' · ')}
                                                            </p>
                                                        )}
                                                    </div>
                                                </button>

                                                <div className="flex items-center gap-1 shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditForm(addr)}
                                                        className="p-2 rounded-xl hover:bg-surface-container text-[#3d4949] hover:text-[#006a69] cursor-pointer"
                                                        title="Edit address"
                                                    >
                                                        <Edit3 className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(addr.id)}
                                                        className="p-2 rounded-xl hover:bg-red-50 text-[#3d4949] hover:text-red-600 cursor-pointer"
                                                        title="Delete address"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </>
                    ) : (
                        <form id="address-selector-form" onSubmit={handleSaveAddress} className="space-y-4">
                            {saveError && (
                                <div className="bg-red-50 border border-red-200 rounded-2xl p-3 text-xs font-semibold text-red-800">
                                    {saveError}
                                </div>
                            )}
                            {/* Quick GPS + Search Bar */}
                            <div className="flex flex-col sm:flex-row gap-2">
                                <div className="flex-1 flex gap-2">
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        placeholder="Search area, street, or landmark..."
                                        className="flex-1 px-3.5 py-2.5 bg-white border border-outline-variant/40 rounded-xl text-xs sm:text-sm font-medium outline-none focus:border-[#006a69]"
                                    />
                                    <button
                                        type="button"
                                        disabled={searching}
                                        onClick={handleSearchAddress}
                                        className="px-3.5 py-2.5 bg-[#006a69] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                    >
                                        <Search className="w-3.5 h-3.5" />
                                        <span>{searching ? '...' : 'Search'}</span>
                                    </button>
                                </div>
                                <button
                                    type="button"
                                    disabled={locating}
                                    onClick={handleUseCurrentLocation}
                                    className="px-3.5 py-2.5 bg-[#e6f4f1] text-[#006a69] border border-[#006a69]/25 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                    <Navigation className="w-3.5 h-3.5" />
                                    <span>{locating ? 'Locating...' : 'Use Current Location'}</span>
                                </button>
                            </div>

                            {searchResults.length > 0 && (
                                <div className="bg-white rounded-xl border border-outline-variant/30 divide-y divide-outline-variant/20 max-h-40 overflow-y-auto">
                                    {searchResults.map((item) => (
                                        <button
                                            key={item.place_id}
                                            type="button"
                                            onClick={() => handlePickSearchResult(item)}
                                            className="w-full px-3.5 py-2.5 text-left text-xs text-[#0b1c30] hover:bg-[#e6f4f1]/60 transition-colors cursor-pointer"
                                        >
                                            {item.display_name}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {/* Interactive Pin Map */}
                            <AddressPickerMap
                                latitude={latitude}
                                longitude={longitude}
                                onLocationChange={handleMapPinChange}
                            />

                            {Number.isFinite(latitude) && Number.isFinite(longitude) ? (
                                <p className="text-[11px] font-bold text-[#006c49]">
                                    Pinned GPS Coordinates: {latitude.toFixed(5)}, {longitude.toFixed(5)}
                                </p>
                            ) : (
                                <p className="text-[11px] font-semibold text-amber-800">
                                    Tap on the map or click &quot;Use Current Location&quot; to set your exact destination pin.
                                </p>
                            )}

                            {/* Label Selector */}
                            <div>
                                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#3d4949] mb-1.5">
                                    Save As
                                </label>
                                <div className="flex gap-2">
                                    {LABEL_OPTIONS.map(({ id, icon: Icon }) => (
                                        <button
                                            key={id}
                                            type="button"
                                            onClick={() => setLabel(id)}
                                            className={`flex-1 py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                                                label === id
                                                    ? 'bg-[#006a69] text-white border-[#006a69]'
                                                    : 'bg-white text-[#0b1c30] border-outline-variant/40 hover:border-[#006a69]'
                                            }`}
                                        >
                                            <Icon className="w-3.5 h-3.5" />
                                            <span>{id}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Full Address & Landmark */}
                            <div>
                                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#3d4949] mb-1">
                                    Full Address *
                                </label>
                                <textarea
                                    rows={2}
                                    required
                                    value={fullAddress}
                                    onChange={(e) => setFullAddress(e.target.value)}
                                    placeholder="House / Flat No., Building, Street, Area..."
                                    className="w-full p-3 bg-white border border-outline-variant/40 rounded-xl text-xs sm:text-sm font-medium outline-none resize-none focus:border-[#006a69]"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#3d4949] mb-1">
                                        Landmark (Optional)
                                    </label>
                                    <input
                                        type="text"
                                        value={landmark}
                                        onChange={(e) => setLandmark(e.target.value)}
                                        placeholder="Near temple, school..."
                                        className="w-full px-3 py-2.5 bg-white border border-outline-variant/40 rounded-xl text-xs font-medium outline-none focus:border-[#006a69]"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#3d4949] mb-1">
                                        Contact Name
                                    </label>
                                    <input
                                        type="text"
                                        value={contactName}
                                        onChange={(e) => setContactName(e.target.value)}
                                        placeholder="Recipient name"
                                        className="w-full px-3 py-2.5 bg-white border border-outline-variant/40 rounded-xl text-xs font-medium outline-none focus:border-[#006a69]"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#3d4949] mb-1">
                                        Phone (Optional)
                                    </label>
                                    <input
                                        type="tel"
                                        value={contactPhone}
                                        onChange={(e) => setContactPhone(e.target.value)}
                                        placeholder="Contact number"
                                        className="w-full px-3 py-2.5 bg-white border border-outline-variant/40 rounded-xl text-xs font-medium outline-none focus:border-[#006a69]"
                                    />
                                </div>
                            </div>
                        </form>
                    )}
                </div>

                {/* Sticky Footer for Save Address (Always visible on desktop & mobile) */}
                {mode === 'form' && (
                    <div className="bg-white px-4 sm:px-6 py-3.5 border-t border-outline-variant/25 flex items-center gap-3 shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                setSaveError('');
                                setMode('list');
                            }}
                            className="w-1/3 py-3 bg-white border border-outline-variant/40 rounded-xl text-xs sm:text-sm font-bold text-[#3d4949] hover:bg-surface-container cursor-pointer"
                        >
                            Back
                        </button>
                        <button
                            type="submit"
                            form="address-selector-form"
                            disabled={saving}
                            className="flex-1 py-3 bg-[#006a69] hover:bg-[#005655] text-white rounded-xl text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                            {saving ? (
                                <>
                                    <div className="spinner-ring w-4 h-4 border-2" />
                                    <span>Saving Address...</span>
                                </>
                            ) : (
                                <span>{editingId ? 'Save Changes' : 'Save Address'}</span>
                            )}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AddressSelectorModal;
