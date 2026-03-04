import axios from 'axios';
import { performance } from 'perf_hooks';

/**
 * SIMULATED LOAD TEST SCRIPT
 * This script simulates concurrent NFC scan requests to test backend responsiveness.
 */

const BASE_URL = 'http://localhost:5000/api/v1';
const TEST_TOKEN = 'YOUR_ADMIN_JWT_HERE'; // Replace with a valid token

const simulateScan = async (_id: number) => {
    const start = performance.now();
    try {
        const response = await axios.post(`${BASE_URL}/scan/nfc`, {
            nfcId: "A1B2C3D4",
            balance: 500,
            expiry: "2029-12-31",
            token: "VALID_TOKEN_HERE",
            busId: "BUS-101",
            routeId: "ROUTE-7",
            location: { lat: 27.7172, lng: 85.3240 }
        }, {
            headers: { Authorization: `Bearer ${TEST_TOKEN}` }
        });

        const end = performance.now();
        return { success: true, time: end - start, scanId: response.data.scanId };
    } catch (error: any) {
        const end = performance.now();
        return { success: false, time: end - start, error: error.message };
    }
};

export const runLoadTest = async (concurrent: number) => {
    console.log(`🚀 Starting Load Test: ${concurrent} concurrent requests...`);
    const promises = [];
    for (let i = 0; i < concurrent; i++) {
        promises.push(simulateScan(i));
    }

    const results = await Promise.all(promises);
    const successes = results.filter(r => r.success);
    const failures = results.filter(r => !r.success);

    const avgTime = successes.reduce((a, b) => a + b.time, 0) / successes.length;

    console.log(`\n📊 LOAD TEST RESULTS:`);
    console.log(`Total Requests: ${concurrent}`);
    console.log(`✔ Success: ${successes.length}`);
    console.log(`✖ Failure: ${failures.length}`);
    console.log(`⚡ Average Latency: ${avgTime.toFixed(2)}ms`);

    if (failures.length > 0) {
        console.log(`First Error: ${failures[0].error}`);
    }
};
