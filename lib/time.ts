// Site-wide time zone. West Africa Time (Africa/Lagos) is the default.
// The proxy sets a `tz` cookie from the visitor's IP location (Vercel's x-vercel-ip-timezone header),
// and every public screen formats times in that zone.

export const DEFAULT_TZ = 'Africa/Lagos';
export const TZ_COOKIE = 'tz';

export function isValidTz(tz: string | null | undefined): tz is string {
	if (!tz) return false;
	try {
		new Intl.DateTimeFormat('en', { timeZone: tz });
		return true;
	} catch {
		return false;
	}
}

/** The viewer's time zone (browser only; the server and any missing cookie fall back to WAT). */
export function getTz(): string {
	if (typeof document === 'undefined') return DEFAULT_TZ;
	const m = document.cookie.match(/(?:^|; )tz=([^;]+)/);
	const v = m ? decodeURIComponent(m[1]) : null;
	return isValidTz(v) ? v : DEFAULT_TZ;
}

/** 24-hour clock, e.g. 18:30 */
export function fmtClock(value: string | number | Date, withSeconds = false): string {
	return new Date(value).toLocaleTimeString([], {
		hour: '2-digit',
		minute: '2-digit',
		...(withSeconds ? { second: '2-digit' } : {}),
		hourCycle: 'h23',
		timeZone: getTz(),
	});
}

/** Any date or time format in the viewer's zone */
export function fmtIn(value: string | number | Date, options: Intl.DateTimeFormatOptions): string {
	return new Date(value).toLocaleString([], { ...options, timeZone: getTz() });
}

/** Short zone name, e.g. WAT */
export function tzName(): string {
	const tz = getTz();
	const abbr = new Intl.DateTimeFormat('en-NG', { timeZone: tz, timeZoneName: 'short' })
		.formatToParts(new Date())
		.find((p) => p.type === 'timeZoneName')?.value;
	return abbr ?? tz;
}

/** YYYY-MM-DD of an instant in the viewer's zone */
export function ymdInTz(value: string | number | Date, tz: string = getTz()): string {
	return new Date(value).toLocaleDateString('en-CA', { timeZone: tz });
}

function offsetMs(at: Date, tz: string): number {
	const p = new Intl.DateTimeFormat('en-US', {
		timeZone: tz,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric',
	}).formatToParts(at);
	const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
	return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant a calendar day starts in the viewer's zone */
export function zonedMidnight(y: number, m: number, d: number, tz: string = getTz()): Date {
	const guess = Date.UTC(y, m - 1, d);
	let t = guess - offsetMs(new Date(guess), tz);
	t = guess - offsetMs(new Date(t), tz);
	return new Date(t);
}

/** Today's calendar day in the viewer's zone, as a local-midnight Date (what the date bar works with) */
export function todayInTz(): Date {
	const [y, m, d] = ymdInTz(new Date()).split('-').map(Number);
	return new Date(y, m - 1, d);
}
