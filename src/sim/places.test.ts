import { describe, expect, it } from 'vitest';
import { chartPlaceName, locate, locationLabel } from './places';

describe('place and zone names', () => {
  it('reads Hoffender as a place in the Frostmere Wilds', () => {
    expect(locationLabel('hoffender', 100, 140, 256, 256)).toBe('Hoffender - Frostmere Wilds');
    expect(chartPlaceName('hearthpass')).toBe('Hearth Pass');
    expect(chartPlaceName('valdoria_road')).toBe('Valdoria Road');
    expect(chartPlaceName('zorvath_watch')).toBe('Zorvath Watch');
  });

  it('names the docks, the west dock, and the east dock', () => {
    const docks = locate('hoffender', 20, 200, 256, 256);
    expect(docks.place).toBe('Hoffender Docks');
    expect(docks.zone).toBe('Frostmere Wilds');
    expect(locationLabel('thornhaven', 20, 140, 256, 256)).toBe('Thornhaven West Dock - Kingdom of Valdoria');
    expect(locationLabel('valdoria', 240, 112, 256, 256)).toBe('Valdoria East Dock - Kingdom of Valdoria');
  });

  it('capitalizes The and keeps Hearth Pass in Frostfang Reach', () => {
    expect(locationLabel('frostfang', 90, 180, 256, 256)).toBe('Hearth Pass - Frostfang Reach');
    expect(locationLabel('zasar', 40, 40, 256, 256)).toBe('The Tribal Lands - Tribal Lands');
    expect(locationLabel('dread_march', 40, 40, 256, 256)).toBe('The Dread March - Vescara');
    expect(locate('inn', 0, 0).place).toBe('The Frosthearth Inn');
  });
});
