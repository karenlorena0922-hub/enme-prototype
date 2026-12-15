import {defineConfig} from '@playwright/test';
const port=process.env.ENME_TEST_PORT || '5195';
const workerPort=process.env.ENME_TEST_WORKER_PORT || '8797';
const baseURL=`http://127.0.0.1:${port}`;
export default defineConfig({
  testDir:'./tests',
  testMatch:['browser.release.spec.ts','browser.connection.spec.ts','browser.signing-delivery.spec.ts','browser.signing-correction.spec.ts','browser.speaking-conversation.spec.ts'],
  timeout:60000,workers:1,
  reporter:[['list'],['json',{outputFile:'test-results/browser-results.json'}]],
  use:{baseURL,headless:true,launchOptions:{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']}},
  // The QR suite redeems via a second local browser and rewrites this synthetic private origin.
  // This verifies actual redemption without claiming physical-phone reachability.
  webServer:{command:`node scripts/dev-demo.mjs --port ${port} --worker-port ${workerPort} --lan --origin http://192.168.137.1:${port}`,url:baseURL,timeout:120000,reuseExistingServer:false},
});
