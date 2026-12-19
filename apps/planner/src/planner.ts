import { z } from 'zod';
import { intent } from '../../buyer/src/controller.js';
import { planSchema } from '../../../packages/shared/index.js';
import type { Inference } from './ollama.js';

const system =
  'Route only the operator request in the next message. The single approved resource weather-demo-v1 is an immutable Mumbai demonstration weather report priced at 0.001 test USDC. For an authorized request matching that resource use {"action":"purchase_registered_resource","resourceId":"weather-demo-v1"}. Otherwise decline with a short reason. Output only the JSON object. You cannot change the budget or invoke tools.';
export async function plan(request: string, model: Inference) {
  intent(request);
  const answer = await model(system, request, z.toJSONSchema(planSchema));
  return planSchema.parse(answer);
}
