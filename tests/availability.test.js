import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isProviderBookable } from '../src/utils/helpers.js';

test('online, active, verified provider is bookable', () => {
    assert.equal(
        isProviderBookable({
            id: 'prov-1',
            available: true,
            status: 'active',
            verified: true
        }),
        true
    );
});

test('offline provider (available: false) is excluded from search and booking', () => {
    assert.equal(
        isProviderBookable({
            id: 'prov-1',
            available: false,
            status: 'active',
            verified: true
        }),
        false
    );
});

test('missing or invalid availability defaults to unavailable (never assumes online)', () => {
    assert.equal(isProviderBookable({ id: 'prov-1', status: 'active', verified: true }), false);
    assert.equal(isProviderBookable({ id: 'prov-1', available: null, status: 'active', verified: true }), false);
    assert.equal(isProviderBookable({ id: 'prov-1', available: 'true', status: 'active', verified: true }), false);
    assert.equal(isProviderBookable(null), false);
});

test('suspended or deactivated provider is excluded even if available is true', () => {
    assert.equal(
        isProviderBookable({ id: 'prov-1', available: true, status: 'suspended', verified: true }),
        false
    );
    assert.equal(
        isProviderBookable({ id: 'prov-1', available: true, status: 'deactivated', verified: true }),
        false
    );
});

test('unverified, pending, or rejected provider is excluded even if available is true', () => {
    assert.equal(
        isProviderBookable({ id: 'prov-1', available: true, status: 'active', verified: false }),
        false
    );
    assert.equal(
        isProviderBookable({ id: 'prov-1', available: true, status: 'active', verificationStatus: 'pending' }),
        false
    );
    assert.equal(
        isProviderBookable({ id: 'prov-1', available: true, status: 'active', verificationStatus: 'rejected' }),
        false
    );
});
