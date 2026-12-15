export type Point = [
    number,
    number
];
export const CENTER: Point = [55.7406, 37.8658];
export const categories = ['Высокий бордюр', 'Лестница', 'Нет пандуса', 'Неисправный лифт', 'Узкий проход', 'Повреждённый тротуар', 'Строительные работы', 'Недоступный вход', 'Доступный пандус', 'Доступный вход', 'Спецпарковка'];
export const labels = { red: 'Препятствие', yellow: 'Частичная доступность', green: 'Доступный объект' };
export const symbols = { red: '!', yellow: '~', green: '✓' };
export type Mark = {
    id: string;
    user_id?: string;
    category: string;
    status: string;
    lat: number;
    lon: number;
    description: string;
    photo: string;
    created?: string;
    confirmations?: number;
    reports?: number;
    pending?: boolean;
};
export type Route = {
    points: Point[];
    meters: number;
    seconds: number;
    near?: Mark[];
};
export function read(key: string, fallback: any) { try {
    return JSON.parse(localStorage.getItem('awo:' + key) || 'null') ?? fallback;
}
catch {
    return fallback;
} }
export function store(key: string, value: any) { localStorage.setItem('awo:' + key, JSON.stringify(value)); }
export function id() { return crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = crypto.getRandomValues(new Uint8Array(1))[0] % 16; return (c === 'x' ? r : (r & 3) | 8).toString(16); }); }
export async function api(path: string, method = 'GET', body?: any) { const token = read('token', ''); const response = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }); const data = await response.json(); if (!response.ok)
    throw new Error(typeof data.detail === 'string' ? data.detail : 'Проверьте введённые данные'); return data; }
export function location(): Promise<Point> { return new Promise((resolve, reject) => { if (!navigator.geolocation)
    return reject(new Error('GPS не поддерживается')); navigator.geolocation.getCurrentPosition(p => resolve([p.coords.latitude, p.coords.longitude]), () => reject(new Error('Не удалось получить GPS. Проверьте разрешение и HTTPS.')), { enableHighAccuracy: true, timeout: 12000 }); }); }
export function imageFile(file: File): Promise<string> { return new Promise((resolve, reject) => { if (!file || !file.type.startsWith('image/'))
    return reject(new Error('Выберите изображение')); const img = new Image(); const url = URL.createObjectURL(file); img.onload = () => { const s = Math.min(1, 900 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', .72)); }; img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Не удалось открыть фото')); }; img.src = url; }); }
export function nearRoute(route: Route, marks: Mark[]) { const scale = 111320, cos = Math.cos(CENTER[0] * Math.PI / 180); return marks.filter(m => m.status !== 'green' && !m.pending && route.points.some((b, i) => { if (!i)
    return false; const a = route.points[i - 1]; const x = (b[1] - a[1]) * cos, y = b[0] - a[0], px = (m.lon - a[1]) * cos, py = m.lat - a[0]; const t = Math.max(0, Math.min(1, (px * x + py * y) / (x * x + y * y || 1))); return Math.hypot(px - t * x, py - t * y) * scale < 35; })); }
export function distance(m: number) { return m >= 1000 ? (m / 1000).toFixed(1) + ' км' : Math.round(m) + ' м'; }
