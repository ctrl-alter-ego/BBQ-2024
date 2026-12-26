// The BBQ rules. Wind is in metres per second, temperature in Celsius, rain in mm.
const MAX_WIND = 10; // about 22 mph
const MIN_EVENING_TEMP = 15;
const MAX_RAIN = 2.5;

export const toMph = (metresPerSecond) => Math.round(metresPerSecond * 2.237);

export const formatTemp = (celsius, units) => {
  const value = Math.round(units === 'imperial' ? celsius * 1.8 + 32 : celsius);
  return `${value === 0 ? 0 : value}°${units === 'imperial' ? 'F' : 'C'}`;
};

export const formatRain = (mm) => (mm > 0 && mm < 0.1 ? 'Under 0.1 mm' : `${Number(mm.toFixed(1))} mm`);

export function assessDay(day) {
  const tooWindy = day.wind >= MAX_WIND;
  const tooCold = day.feelsEvening <= MIN_EVENING_TEMP;
  const tooWet = day.rain >= MAX_RAIN;
  return { good: !tooWindy && !tooCold && !tooWet, tooWindy, tooCold, tooWet };
}

export function explainDay(day, units) {
  const { good, tooWindy, tooCold, tooWet } = assessDay(day);
  const evening = formatTemp(day.feelsEvening, units);

  if (good) {
    const rain = day.rain > 0 ? 'Keep a brolly handy, as there could be a little rain.' : 'No rain is forecast.';
    return [`It should feel like ${evening} in the evening, and the wind is low enough.`, rain];
  }

  const reasons = [];
  if (tooCold) reasons.push(`It's not warm enough. It'll only feel like ${evening} in the evening.`);
  if (tooWet) reasons.push(`It's going to rain a lot. The forecast says ${day.description}.`);
  if (tooWindy) reasons.push(`It's too windy, at ${toMph(day.wind)} mph.`);
  return reasons;
}
