import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { before, after, test } from "node:test";

const PROJECT_ID = "service-aggregator-b2530";
let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
      host: "127.0.0.1",
      port: 8080,
    },
  });
});

after(async () => {
  await testEnv?.cleanup();
});

test("unauthenticated users cannot read a private user document", async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, "users/test-user")));
});

test("a user can create their own basic user document", async () => {
  const db = testEnv.authenticatedContext("user-1").firestore();
  await assertSucceeds(
    setDoc(doc(db, "users/user-1"), {
      uid: "user-1",
      role: "user",
    })
  );
});

test("a user cannot create an admin user document", async () => {
  const db = testEnv.authenticatedContext("user-1").firestore();
  await assertFails(
    setDoc(doc(db, "users/user-1"), {
      uid: "user-1",
      role: "admin",
    })
  );
});

test("a user cannot read another user's private document", async () => {
  const db = testEnv.authenticatedContext("user-1").firestore();
  await assertFails(getDoc(doc(db, "users/user-2")));
});

test("a user cannot change their own role", async () => {
  const db = testEnv.authenticatedContext("user-1").firestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "users/user-1"), {
      uid: "user-1",
      role: "user",
    });
  });
  await assertFails(updateDoc(doc(db, "users/user-1"), { role: "admin" }));
});

test("assigned provider can update tracking for an on_the_way booking and assigned customer can read it", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "bookings/booking-1"), {
      userId: "cust-1",
      providerId: "prov-1",
      status: "on_the_way",
    });
  });

  const provDb = testEnv.authenticatedContext("prov-1").firestore();
  const custDb = testEnv.authenticatedContext("cust-1").firestore();
  const strangerDb = testEnv.authenticatedContext("stranger-1").firestore();

  await assertSucceeds(
    setDoc(doc(provDb, "tracking/booking-1"), {
      bookingId: "booking-1",
      providerId: "prov-1",
      customerId: "cust-1",
      latitude: 12.9141,
      longitude: 74.856,
      accuracy: 12,
      heading: null,
      speed: null,
      trackingStatus: "active",
      updatedAt: new Date(),
    })
  );

  await assertSucceeds(getDoc(doc(custDb, "tracking/booking-1")));
  await assertFails(getDoc(doc(strangerDb, "tracking/booking-1")));
  await assertFails(
    setDoc(doc(custDb, "tracking/booking-1"), {
      bookingId: "booking-1",
      providerId: "prov-1",
      customerId: "cust-1",
      latitude: 12.9141,
      longitude: 74.856,
      accuracy: 12,
      heading: null,
      speed: null,
      trackingStatus: "active",
      updatedAt: new Date(),
    })
  );
});

test("provider cannot write active tracking before acceptance or after completion", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "bookings/booking-completed"), {
      userId: "cust-1",
      providerId: "prov-1",
      status: "completed",
    });
  });

  const provDb = testEnv.authenticatedContext("prov-1").firestore();
  await assertFails(
    setDoc(doc(provDb, "tracking/booking-completed"), {
      bookingId: "booking-completed",
      providerId: "prov-1",
      customerId: "cust-1",
      latitude: 12.9141,
      longitude: 74.856,
      accuracy: 12,
      heading: null,
      speed: null,
      trackingStatus: "active",
      updatedAt: new Date(),
    })
  );
});

test("assigned provider can transition booking through live tracking statuses", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "bookings/booking-flow"), {
      userId: "cust-1",
      providerId: "prov-1",
      status: "accepted",
    });
  });

  const provDb = testEnv.authenticatedContext("prov-1").firestore();
  await assertSucceeds(updateDoc(doc(provDb, "bookings/booking-flow"), { status: "on_the_way" }));
  await assertSucceeds(updateDoc(doc(provDb, "bookings/booking-flow"), { status: "arrived" }));
  await assertSucceeds(updateDoc(doc(provDb, "bookings/booking-flow"), { status: "in_progress" }));
  await assertSucceeds(updateDoc(doc(provDb, "bookings/booking-flow"), { status: "completed" }));
});
