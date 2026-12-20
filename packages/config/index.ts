import { readFileSync } from 'node:fs';
import { z } from 'zod';
import {
  accountAddress,
  check,
  parseJson,
  sha256,
  positiveAmount,
  uintString,
  ORIGIN,
  PATH,
  RESOURCE_ID,
  MIME,
} from '../shared/index.js';

export const CHAIN = 84532;
export const NETWORK = `eip155:${CHAIN}` as const;
// Circle's public Base Sepolia contract. This is the verifying contract, never a credential.
export const USDC_CONTRACT = '0x036CbD53842c5426634e7929541eC2318f3dCF7e' as const;
export const TOKEN = USDC_CONTRACT;
export const RPC = 'https://sepolia.base.org';
export const WITNESS = 'https://base-sepolia-rpc.publicnode.com';
export const FACILITATOR = 'https://x402.org/facilitator';
export const EXPLORER = 'https://sepolia.basescan.org';
// Count the inclusion block as confirmation one. Require a later canonical head.
export const MIN_CONFIRMATIONS = 2n;
export const PRICE = 1000n;
export const DOMAIN = Object.freeze({
  name: 'USDC',
  version: '2',
  chainId: CHAIN,
  verifyingContract: TOKEN,
} as const);
export const MODEL = 'qwen2.5:1.5b';
export const SMALL_MODEL = 'qwen2.5:0.5b';
export const approvedModel = z.enum([MODEL, SMALL_MODEL]);
const one = z.literal(1);
const profile = z.strictObject({
  schemaVersion: one,
  environment: z.literal('testnet'),
  network: z.literal(NETWORK),
  chainId: z.literal(CHAIN),
  asset: z.strictObject({
    symbol: z.literal('USDC'),
    address: z.literal(TOKEN),
    decimals: z.literal(6),
    domainName: z.literal('USDC'),
    domainVersion: z.literal('2'),
  }),
  allowedSchemes: z.tuple([z.literal('exact')]),
  allowedTransferMethods: z.tuple([z.literal('eip3009')]),
  limits: z.strictObject({
    maxRequestAtomic: positiveAmount,
    maxDailyAtomic: positiveAmount,
    approvalAboveAtomic: uintString,
    maxPaidResourcesPerTask: one,
    maxConcurrentPayments: one,
    maxAuthorizationsPerPurchase: one,
    maxSignedSubmissionsPerPurchase: one,
    maxUnpaidAttempts: z.literal(2),
    maxPaymentsPerMinute: z.literal(5),
    maxAuthorizationSeconds: z.literal(60),
  }),
  mainnetEnabled: z.literal(false),
});
const resourceList = z.tuple([
  z.strictObject({
    id: z.literal(RESOURCE_ID),
    version: z.literal('1'),
    origin: z.literal(ORIGIN),
    path: z.literal(PATH),
    method: z.literal('GET'),
    query: z.tuple([]),
    payToFrom: z.literal('SELLER_PAY_TO_ADDRESS'),
    network: z.literal(NETWORK),
    asset: z.literal(TOKEN),
    priceAtomic: z.literal('1000'),
    scheme: z.literal('exact'),
    maxBytes: z.literal(65536),
    mimeType: z.literal(MIME),
    schema: z.literal('WeatherDemoV1'),
    immutable: z.literal(true),
  }),
]);
const envSchema = z.strictObject({
  APP_ENV: z.literal('testnet'),
  EXECUTION_MODE: z.enum(['dry-run', 'testnet']),
  NETWORK: z.literal(NETWORK),
  CHAIN_ID: z.literal(`${CHAIN}`),
  BASE_RPC_URL: z.literal(RPC),
  X402_FACILITATOR_URL: z.literal(FACILITATOR),
  USDC_ADDRESS: z.literal(TOKEN),
  USDC_DECIMALS: z.literal('6'),
  SELLER_PAY_TO_ADDRESS: accountAddress,
  BUYER_PUBLIC_ADDRESS: accountAddress,
  SELLER_BASE_URL: z.literal(ORIGIN),
  OLLAMA_MODEL: approvedModel,
  MAX_REQUEST_ATOMIC: positiveAmount,
  MAX_DAILY_ATOMIC: positiveAmount,
  APPROVAL_ABOVE_ATOMIC: uintString,
  MAX_PAID_RESOURCES_PER_TASK: z.literal('1'),
  MAX_CONCURRENT_PAYMENTS: z.literal('1'),
  MAX_AUTHORIZATION_SECONDS: z.literal('60'),
  ENABLE_MAINNET: z.literal('false'),
  ENABLE_LIVE_TESTNET_TESTS: z.enum(['true', 'false']),
  ENABLE_EXTERNAL_LLM: z.literal('false'),
  LOG_LEVEL: z.literal('info'),
});
export const keys = Object.keys(envSchema.shape);
const setupTemplate = envSchema.extend({
  BUYER_PUBLIC_ADDRESS: z.literal(''),
  SELLER_PAY_TO_ADDRESS: z.literal(''),
  EXECUTION_MODE: z.literal('dry-run'),
  ENABLE_LIVE_TESTNET_TESTS: z.literal('false'),
});
export function files() {
  return {
    rules: parseJson(readFileSync('config/policy.testnet.json', 'utf8')),
    resources: parseJson(readFileSync('config/resources.testnet.json', 'utf8')),
  };
}
function validateLimits(
  env: Pick<
    z.infer<typeof envSchema>,
    'MAX_REQUEST_ATOMIC' | 'MAX_DAILY_ATOMIC' | 'APPROVAL_ABOVE_ATOMIC'
  >,
  rules: z.infer<typeof profile>,
) {
  const request = BigInt(env.MAX_REQUEST_ATOMIC),
    day = BigInt(env.MAX_DAILY_ATOMIC),
    threshold = BigInt(env.APPROVAL_ABOVE_ATOMIC);
  const l = rules.limits,
    maxRequest = BigInt(l.maxRequestAtomic),
    maxDay = BigInt(l.maxDailyAtomic),
    maxAuto = BigInt(l.approvalAboveAtomic);
  check(
    maxRequest <= 10000n &&
      maxDay <= 100000n &&
      maxAuto <= 5000n &&
      maxAuto <= maxRequest &&
      maxRequest <= maxDay,
    'UNSAFE_POLICY',
  );
  check(
    request <= maxRequest &&
      day <= maxDay &&
      threshold <= maxAuto &&
      threshold <= request &&
      request <= day,
    'POLICY_WIDENING',
  );
  return { request, day, threshold };
}
export function validateSetup(input: unknown) {
  const source = files();
  resourceList.parse(source.resources);
  validateLimits(setupTemplate.parse(input), profile.parse(source.rules));
}
export function config(input: unknown, source = files()) {
  const rules = profile.parse(source.rules);
  const [resource] = resourceList.parse(source.resources);
  const env = envSchema.parse(input);
  const buyer = env.BUYER_PUBLIC_ADDRESS,
    recipient = env.SELLER_PAY_TO_ADDRESS;
  check(buyer !== recipient, 'SAME_WALLET');
  const { request, day, threshold } = validateLimits(env, rules);
  const digest = sha256(
    JSON.stringify({ rules, resource, env: { ...env, ENABLE_LIVE_TESTNET_TESTS: undefined } }),
  );
  const purchaseId = sha256(
    JSON.stringify([
      NETWORK,
      resource.origin,
      resource.id,
      resource.version,
      resource.method,
      resource.path,
      resource.query,
    ]),
  );
  return Object.freeze({
    buyer,
    recipient,
    request,
    day,
    threshold,
    mode: env.EXECUTION_MODE,
    liveOptIn: env.ENABLE_LIVE_TESTNET_TESTS === 'true',
    network: NETWORK,
    price: PRICE,
    digest,
    purchaseId,
    policyVersion: rules.schemaVersion,
  });
}
export type Policy = ReturnType<typeof config>;
export function environment(source: NodeJS.ProcessEnv = process.env) {
  return Object.fromEntries(keys.map((key) => [key, source[key]]));
}
