import { PATH, RESOURCE_ID, weather, catalog } from '../../../packages/shared/index.js';
export const dataset = Object.freeze(
  weather.parse({
    resourceId: RESOURCE_ID,
    version: '1',
    city: 'Mumbai',
    temperatureC: 29,
    humidityPercent: 72,
    conditions: 'Partly cloudy',
    source: 'local-demo-dataset',
  }),
);
export const listing = catalog.parse({
  resources: [{ id: RESOURCE_ID, path: PATH, version: '1' }],
});
