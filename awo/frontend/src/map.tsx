import { CENTER, Point, Mark, Route, symbols, api } from './data.js';
let ymPromise: Promise<any> | null = null;
export function loadYandex(key: string) { if (!key)
    return Promise.reject(new Error('Нет ключа')); if (ymPromise)
    return ymPromise; ymPromise = new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = 'https://api-maps.yandex.ru/2.1/?apikey=' + encodeURIComponent(key) + '&lang=ru_RU'; const t = setTimeout(() => reject(new Error('Яндекс недоступен')), 8000); s.onerror = () => { clearTimeout(t); reject(new Error('Яндекс недоступен')); }; s.onload = () => window.ymaps.ready(() => { clearTimeout(t); resolve(window.ymaps); }); document.head.appendChild(s); }); return ymPromise; }
export async function searchPlaces(q: string, ym: any) { if (ym) {
    try {
        const control = new ym.control.SearchControl({ options: { provider: 'yandex#search', noPlacemark: true, noCentering: true, noPopup: true, results: 5 } });
        await control.search('Москва, Новокосино, ' + q);
        const found = control.getResultsArray().map((o: any) => ({ name: o.properties.get('name') || o.properties.get('text') || q, point: o.geometry.getCoordinates() }));
        if (found.length)
            return found;
    }
    catch { }
    try {
        const result = await ym.geocode('Москва, ' + q, { results: 5 });
        const items: any[] = [];
        result.geoObjects.each((o: any) => items.push({ name: o.getAddressLine(), point: o.geometry.getCoordinates() }));
        if (items.length)
            return items;
    }
    catch { }
} return api('/search?q=' + encodeURIComponent(q)); }
export async function makeRoutes(a: Point, b: Point, ym: any): Promise<Route[]> { if (ym) {
    try {
        const multi = new ym.multiRouter.MultiRoute({ referencePoints: [a, b], params: { routingMode: 'pedestrian', results: 3 } }, { boundsAutoApply: false });
        return await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(Error('Маршрутизация недоступна')), 18000); multi.model.events.add('requestfail', () => { clearTimeout(timer); reject(Error('Маршрутизация недоступна')); }); multi.model.events.add('requestsuccess', () => { clearTimeout(timer); const out: Route[] = []; try {
            multi.getRoutes().each((r: any) => { const points: Point[] = []; r.getPaths().each((p: any) => { const g = p.geometry; const line = g && g.getCoordinates ? g.getCoordinates() : p.model?.properties?.get('coordinates'); if (Array.isArray(line))
                points.push(...line); }); if (points.length > 1)
                out.push({ points, meters: r.properties.get('distance').value, seconds: r.properties.get('duration').value }); });
            if (out.length)
                resolve(out);
            else
                reject(Error('Нет маршрутов'));
        }
        catch (e) {
            reject(e);
        } }); });
    }
    catch { }
} return api('/route', 'POST', { a, b }); }
const TILE = 256;
function world(p: Point, z: number) { const n = TILE * 2 ** z; const lat = Math.max(-85, Math.min(85, p[0])) * Math.PI / 180; return [(p[1] + 180) / 360 * n, (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2 * n]; }
function coords(x: number, y: number, z: number): Point { const n = TILE * 2 ** z; return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI, x / n * 360 - 180]; }
class OSM extends React.Component {
    state = { center: CENTER, z: 15, w: 800, h: 600, error: false };
    el: any;
    drag: any = null;
    pointers = new Map<number, number[]>();
    observer: any;
    componentDidMount() { this.observer = new ResizeObserver(() => { if (this.el)
        this.setState({ w: this.el.clientWidth, h: this.el.clientHeight }); }); this.observer.observe(this.el); this.el.addEventListener('wheel', this.wheel, { passive: false }); }
    componentWillUnmount() { this.observer.disconnect(); this.el.removeEventListener('wheel', this.wheel); }
    componentDidUpdate(prev: any) { if (prev.focus !== this.props.focus && this.props.focus)
        this.setState({ center: this.props.focus }); }
    wheel = (e: any) => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1 : -1); };
    zoom = (v: number) => this.setState((s: any) => ({ z: Math.max(3, Math.min(19, s.z + v)) }));
    down = (e: any) => { if (e.button !== 0 && e.pointerType === 'mouse')
        return; this.el.setPointerCapture(e.pointerId); this.pointers.set(e.pointerId, [e.clientX, e.clientY]); if (this.pointers.size === 2) {
        const [a, b] = Array.from(this.pointers.values());
        this.drag = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.state.z, moved: true };
    }
    else
        this.drag = { x: e.clientX, y: e.clientY, center: world(this.state.center, this.state.z), moved: false }; };
    move = (e: any) => { if (!this.pointers.has(e.pointerId) || !this.drag)
        return; this.pointers.set(e.pointerId, [e.clientX, e.clientY]); if (this.pointers.size === 2 && this.drag.pinch) {
        const [a, b] = Array.from(this.pointers.values());
        this.setState({ z: Math.max(3, Math.min(19, this.drag.z + Math.round(Math.log2(Math.hypot(a[0] - b[0], a[1] - b[1]) / this.drag.pinch)))) });
        return;
    } if (this.drag.pinch)
        return; const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y; if (Math.hypot(dx, dy) > 5)
        this.drag.moved = true; if (this.drag.moved)
        this.setState({ center: coords(this.drag.center[0] - dx, this.drag.center[1] - dy, this.state.z) }); };
    up = (e: any) => { if (this.drag && !this.drag.moved && this.pointers.size === 1) {
        const r = this.el.getBoundingClientRect(), c = world(this.state.center, this.state.z);
        this.props.onPick(coords(c[0] + e.clientX - r.left - this.state.w / 2, c[1] + e.clientY - r.top - this.state.h / 2, this.state.z));
    } this.pointers.delete(e.pointerId); if (!this.pointers.size)
        this.drag = null; };
    render() { const { center, z, w, h, error } = this.state, c = world(center, z), left = c[0] - w / 2, top = c[1] - h / 2, tiles = []; const pos = (p: Point) => { const [x, y] = world(p, z); return [x - left, y - top]; }; for (let x = Math.floor(left / 256); x <= Math.floor((left + w) / 256); x++)
        for (let y = Math.floor(top / 256); y <= Math.floor((top + h) / 256); y++) {
            const n = 2 ** z;
            if (y < 0 || y >= n)
                continue;
            tiles.push(<img key={z + '/' + x + '/' + y} draggable="false" className="tile" alt="" onError={() => { if (!this.state.error)
                this.setState({ error: true }); }} src={'https://tile.openstreetmap.org/' + z + '/' + ((x % n + n) % n) + '/' + y + '.png'} style={{ left: x * 256 - left, top: y * 256 - top }}/>);
        } return <div className="osm" ref={(x: any) => this.el = x} onPointerDown={this.down} onPointerMove={this.move} onPointerUp={this.up} onPointerCancel={() => { this.pointers.clear(); this.drag = null; }} role="region" aria-label="Интерактивная карта OpenStreetMap">{tiles}<svg className="route-svg" width={w} height={h}>{this.props.route && <polyline points={this.props.route.points.map((p: Point) => pos(p).join(',')).join(' ')} fill="none" stroke="#2161c9" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round"/>}</svg>{this.props.marks.map((m: Mark) => { const [x, y] = pos([m.lat, m.lon]); return <button key={m.id} className={'pin ' + m.status} style={{ left: x, top: y }} onPointerDown={(e: any) => e.stopPropagation()} onClick={() => this.props.onMark(m)} aria-label={m.category}>{symbols[m.status]}</button>; })}{[this.props.point, this.props.gps, this.props.a, this.props.b].map((p: Point, i: number) => p && <span key={i} className={'map-dot d' + i} style={{ left: pos(p)[0], top: pos(p)[1] }}>{['+', '•', 'A', 'B'][i]}</span>)}{error && <div className="tile-warning">Часть карты недоступна. Проверьте интернет.</div>}<div className="zoom" onPointerDown={(e: any) => e.stopPropagation()}><button onClick={() => this.zoom(1)} aria-label="Увеличить">+</button><button onClick={() => this.zoom(-1)} aria-label="Уменьшить">−</button></div><a className="attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" onPointerDown={(e: any) => e.stopPropagation()}>© OpenStreetMap contributors</a></div>; }
}
class Yandex extends React.Component {
    el: any;
    map: any;
    componentDidMount() { try {
        const ym = this.props.ym;
        this.map = new ym.Map(this.el, { center: this.props.focus || CENTER, zoom: 15, controls: ['zoomControl'] }, { suppressMapOpenBlock: true });
        this.map.events.add('click', (e: any) => this.props.onPick(e.get('coords')));
        this.draw();
    }
    catch {
        this.props.onFail();
    } }
    componentDidUpdate(prev: any) { if (!this.map)
        return; if (prev.focus !== this.props.focus && this.props.focus)
        this.map.setCenter(this.props.focus, 16); this.draw(); this.map.container.fitToViewport(); }
    componentWillUnmount() { if (this.map)
        this.map.destroy(); }
    draw() { const ym = this.props.ym; this.map.geoObjects.removeAll(); this.props.marks.forEach((m: Mark) => { const pin = new ym.Placemark([m.lat, m.lon], { iconContent: symbols[m.status] }, { preset: 'islands#' + ({ red: 'red', yellow: 'yellow', green: 'green' }[m.status]) + 'CircleIcon' }); pin.events.add('click', () => this.props.onMark(m)); this.map.geoObjects.add(pin); }); [this.props.point, this.props.gps, this.props.a, this.props.b].forEach((p: Point, i: number) => { if (p)
        this.map.geoObjects.add(new ym.Placemark(p, { iconContent: ['+', '•', 'A', 'B'][i] }, { preset: 'islands#blueCircleIcon' })); }); if (this.props.route)
        this.map.geoObjects.add(new ym.Polyline(this.props.route.points, {}, { strokeColor: '#2161c9', strokeWidth: 6 })); }
    render() { return <div className="yandex" ref={(x: any) => this.el = x} aria-label="Интерактивная карта Яндекс"/>; }
}
export function MapView(props: any) { return props.ym ? <Yandex {...props}/> : <OSM {...props}/>; }
