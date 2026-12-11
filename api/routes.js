/**
 * Serverless Road Routing Proxy for ServiceHub (OpenRouteService / OSRM)
 *
 * Uses OpenRouteService if OPENROUTESERVICE_API_KEY is configured server-side,
 * or falls back to free public OSRM road routing. Never exposes any private API key
 * to the frontend and never falls back to fake straight-line road distances.
 */

import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';

function getAdminAuth() {
    if (getApps().length > 0) {
        return getAuth(getApp());
    }
    let credential = null;
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
        try {
            credential = cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY));
        } catch (err) {
            console.error('[Routes API] Failed to parse FIREBASE_SERVICE_ACCOUNT_KEY:', err.message);
        }
    } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
        try {
            credential = cert(JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8')));
        } catch (err) {
            console.error('[Routes API] Failed to read GOOGLE_APPLICATION_CREDENTIALS:', err.message);
        }
    } else {
        const localSaPath = path.resolve(process.cwd(), 'service-account.json');
        if (fs.existsSync(localSaPath)) {
            try {
                credential = cert(JSON.parse(fs.readFileSync(localSaPath, 'utf8')));
            } catch (err) {
                console.error('[Routes API] Failed to read local service-account.json:', err.message);
            }
        }
    }
    const app = credential ? initializeApp({ credential }) : initializeApp();
    return getAuth(app);
}

const isValidCoord = (pt) =>
    pt &&
    typeof pt.latitude === 'number' &&
    typeof pt.longitude === 'number' &&
    !Number.isNaN(pt.latitude) &&
    !Number.isNaN(pt.longitude) &&
    pt.latitude >= -90 &&
    pt.latitude <= 90 &&
    pt.longitude >= -180 &&
    pt.longitude <= 180;

const toLatLngPairs = (geoJsonCoords) =>
    Array.isArray(geoJsonCoords)
        ? geoJsonCoords
              .filter((c) => Array.isArray(c) && c.length >= 2)
              .map(([lng, lat]) => [lat, lng])
        : [];

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        return res.status(204).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed. Use POST.' });
    }

    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Missing or invalid Authorization header.' });
    }

    try {
        const token = authHeader.slice(7).trim();
        const adminAuth = getAdminAuth();
        await adminAuth.verifyIdToken(token);
    } catch (err) {
        return res.status(401).json({ error: 'Unauthorized request.', details: err.message });
    }

    const { origin, destination } = req.body || {};
    if (!isValidCoord(origin) || !isValidCoord(destination)) {
        return res.status(400).json({ error: 'Valid origin and destination coordinates are required.' });
    }

    // 1. Optional OpenRouteService (server-side key)
    const orsKey = process.env.OPENROUTESERVICE_API_KEY?.trim();
    if (orsKey) {
        try {
            const orsRes = await fetch('https://api.openrouteservice.org/v2/directions/driving-car/geojson', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: orsKey
                },
                body: JSON.stringify({
                    coordinates: [
                        [origin.longitude, origin.latitude],
                        [destination.longitude, destination.latitude]
                    ]
                })
            });

            if (orsRes.ok) {
                const orsData = await orsRes.json();
                const feature = orsData?.features?.[0];
                const summary = feature?.properties?.summary;
                const routeCoordinates = toLatLngPairs(feature?.geometry?.coordinates);
                if (summary && routeCoordinates.length > 0) {
                    return res.status(200).json({
                        available: true,
                        provider: 'openrouteservice',
                        distanceMeters: typeof summary.distance === 'number' ? summary.distance : null,
                        durationSeconds: typeof summary.duration === 'number' ? Math.round(summary.duration) : null,
                        routeCoordinates
                    });
                }
            }
        } catch (err) {
            console.warn('[Routes API] OpenRouteService request failed, trying OSRM:', err?.message);
        }
    }

    // 2. Free OSRM road routing fallback (no API key required)
    try {
        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?overview=full&geometries=geojson`;
        const osrmRes = await fetch(osrmUrl);
        if (!osrmRes.ok) {
            return res.status(200).json({
                available: false,
                reason: 'Route temporarily unavailable'
            });
        }

        const osrmData = await osrmRes.json();
        const route = osrmData?.routes?.[0];
        const routeCoordinates = toLatLngPairs(route?.geometry?.coordinates);

        if (!route || routeCoordinates.length === 0) {
            return res.status(200).json({
                available: false,
                reason: 'Route temporarily unavailable'
            });
        }

        return res.status(200).json({
            available: true,
            provider: 'osrm',
            distanceMeters: typeof route.distance === 'number' ? route.distance : null,
            durationSeconds: typeof route.duration === 'number' ? Math.round(route.duration) : null,
            routeCoordinates
        });
    } catch (err) {
        console.warn('[Routes API] OSRM routing error:', err?.message);
        return res.status(200).json({
            available: false,
            reason: 'Route temporarily unavailable'
        });
    }
}
