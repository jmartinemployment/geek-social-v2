import { startMockIdp } from "../test/mock-idp";
import { startMockGeekApi } from "./mock-geekapi";

/**
 * The two stand-ins the Playwright library suite runs the site against (`playwright.library.config.ts`): GeekOAuth on 3020, which
 * signs a browser in straight away, and GeekAPI on 3019. Started as a web server of the suite and stopped with it.
 */
export const IDP_PORT = 3020;
export const GEEK_API_PORT = 3019;

async function main(): Promise<void> {
  await startMockIdp({ port: IDP_PORT, approveSignIns: true });
  await startMockGeekApi(GEEK_API_PORT);
  console.log(`Stand-ins listening: GeekOAuth http://127.0.0.1:${IDP_PORT}, GeekAPI http://127.0.0.1:${GEEK_API_PORT}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
