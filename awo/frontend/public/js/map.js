import { CENTER, symbols, api } from './data.js';
let ymPromise = null;
export function loadYandex(key) {
    if (!key)
        return Promise.reject(new Error('Нет ключа'));
    if (ymPromise)
        return ymPromise;
    ymPromise = new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = 'https://api-maps.yandex.ru/2.1/?apikey=' + encodeURIComponent(key) + '&lang=ru_RU'; const t = setTimeout(() => reject(new Error('Яндекс недоступен')), 8000); s.onerror = () => { clearTimeout(t); reject(new Error('Яндекс недоступен')); }; s.onload = () => window.ymaps.ready(() => { clearTimeout(t); resolve(window.ymaps); }); document.head.appendChild(s); });
    return ymPromise;
}
export async function searchPlaces(q, ym) {
    if (ym) {
        try {
            const control = new ym.control.SearchControl({ options: { provider: 'yandex#search', noPlacemark: true, noCentering: true, noPopup: true, results: 5 } });
            await control.search('Москва, Новокосино, ' + q);
            const found = control.getResultsArray().map((o) => ({ name: o.properties.get('name') || o.properties.get('text') || q, point: o.geometry.getCoordinates() }));
            if (found.length)
                return found;
        }
        catch { }
        try {
            const result = await ym.geocode('Москва, ' + q, { results: 5 });
            const items = [];
            result.geoObjects.each((o) => items.push({ name: o.getAddressLine(), point: o.geometry.getCoordinates() }));
            if (items.length)
                return items;
        }
        catch { }
    }
    return api('/search?q=' + encodeURIComponent(q));
}
export async function makeRoutes(a, b, ym) {
    if (ym) {
        try {
            const multi = new ym.multiRouter.MultiRoute({ referencePoints: [a, b], params: { routingMode: 'pedestrian', results: 3 } }, { boundsAutoApply: false });
            return await new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(Error('Маршрутизация недоступна')), 18000);
                multi.model.events.add('requestfail', () => { clearTimeout(timer); reject(Error('Маршрутизация недоступна')); });
                multi.model.events.add('requestsuccess', () => {
                    clearTimeout(timer);
                    const out = [];
                    try {
                        multi.getRoutes().each((r) => {
                            const points = [];
                            r.getPaths().each((p) => {
                                const g = p.geometry;
                                const line = g && g.getCoordinates ? g.getCoordinates() : p.model?.properties?.get('coordinates');
                                if (Array.isArray(line))
                                    points.push(...line);
                            });
                            if (points.length > 1)
                                out.push({ points, meters: r.properties.get('distance').value, seconds: r.properties.get('duration').value });
                        });
                        if (out.length)
                            resolve(out);
                        else
                            reject(Error('Нет маршрутов'));
                    }
                    catch (e) {
                        reject(e);
                    }
                });
            });
        }
        catch { }
    }
    return api('/route', 'POST', { a, b });
}
const TILE = 256;
function world(p, z) { const n = TILE * 2 ** z; const lat = Math.max(-85, Math.min(85, p[0])) * Math.PI / 180; return [(p[1] + 180) / 360 * n, (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2 * n]; }
function coords(x, y, z) { const n = TILE * 2 ** z; return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI, x / n * 360 - 180]; }
class OSM extends React.Component {
    constructor() {
        super(...arguments);
        this.state = { center: CENTER, z: 15, w: 800, h: 600, error: false };
        this.drag = null;
        this.pointers = new Map();
        this.wheel = (e) => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1 : -1); };
        this.zoom = (v) => this.setState((s) => ({ z: Math.max(3, Math.min(19, s.z + v)) }));
        this.down = (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse')
                return;
            this.el.setPointerCapture(e.pointerId);
            this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
            if (this.pointers.size === 2) {
                const [a, b] = Array.from(this.pointers.values());
                this.drag = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.state.z, moved: true };
            }
            else
                this.drag = { x: e.clientX, y: e.clientY, center: world(this.state.center, this.state.z), moved: false };
        };
        this.move = (e) => {
            if (!this.pointers.has(e.pointerId) || !this.drag)
                return;
            this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
            if (this.pointers.size === 2 && this.drag.pinch) {
                const [a, b] = Array.from(this.pointers.values());
                this.setState({ z: Math.max(3, Math.min(19, this.drag.z + Math.round(Math.log2(Math.hypot(a[0] - b[0], a[1] - b[1]) / this.drag.pinch)))) });
                return;
            }
            if (this.drag.pinch)
                return;
            const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
            if (Math.hypot(dx, dy) > 5)
                this.drag.moved = true;
            if (this.drag.moved)
                this.setState({ center: coords(this.drag.center[0] - dx, this.drag.center[1] - dy, this.state.z) });
        };
        this.up = (e) => {
            if (this.drag && !this.drag.moved && this.pointers.size === 1) {
                const r = this.el.getBoundingClientRect(), c = world(this.state.center, this.state.z);
                this.props.onPick(coords(c[0] + e.clientX - r.left - this.state.w / 2, c[1] + e.clientY - r.top - this.state.h / 2, this.state.z));
            }
            this.pointers.delete(e.pointerId);
            if (!this.pointers.size)
                this.drag = null;
        };
    }
    componentDidMount() {
        this.observer = new ResizeObserver(() => {
            if (this.el)
                this.setState({ w: this.el.clientWidth, h: this.el.clientHeight });
        });
        this.observer.observe(this.el);
        this.el.addEventListener('wheel', this.wheel, { passive: false });
    }
    componentWillUnmount() { this.observer.disconnect(); this.el.removeEventListener('wheel', this.wheel); }
    componentDidUpdate(prev) {
        if (prev.focus !== this.props.focus && this.props.focus)
            this.setState({ center: this.props.focus });
    }
    render() {
        const { center, z, w, h, error } = this.state, c = world(center, z), left = c[0] - w / 2, top = c[1] - h / 2, tiles = [];
        const pos = (p) => { const [x, y] = world(p, z); return [x - left, y - top]; };
        for (let x = Math.floor(left / 256); x <= Math.floor((left + w) / 256); x++)
            for (let y = Math.floor(top / 256); y <= Math.floor((top + h) / 256); y++) {
                const n = 2 ** z;
                if (y < 0 || y >= n)
                    continue;
                tiles.push(React.createElement("img", { key: z + '/' + x + '/' + y, draggable: "false", className: "tile", alt: "", onError: () => {
                        if (!this.state.error)
                            this.setState({ error: true });
                    }, src: 'https://tile.openstreetmap.org/' + z + '/' + ((x % n + n) % n) + '/' + y + '.png', style: { left: x * 256 - left, top: y * 256 - top } }));
            }
        return React.createElement("div", { className: "osm", ref: (x) => this.el = x, onPointerDown: this.down, onPointerMove: this.move, onPointerUp: this.up, onPointerCancel: () => { this.pointers.clear(); this.drag = null; }, role: "region", "aria-label": "\u0418\u043D\u0442\u0435\u0440\u0430\u043A\u0442\u0438\u0432\u043D\u0430\u044F \u043A\u0430\u0440\u0442\u0430 OpenStreetMap" },
            tiles,
            React.createElement("svg", { className: "route-svg", width: w, height: h }, this.props.route && React.createElement("polyline", { points: this.props.route.points.map((p) => pos(p).join(',')).join(' '), fill: "none", stroke: "#2161c9", strokeWidth: "6", strokeLinejoin: "round", strokeLinecap: "round" })),
            this.props.marks.map((m) => { const [x, y] = pos([m.lat, m.lon]); return React.createElement("button", { key: m.id, className: 'pin ' + m.status, style: { left: x, top: y }, onPointerDown: (e) => e.stopPropagation(), onClick: () => this.props.onMark(m), "aria-label": m.category }, symbols[m.status]); }),
            [this.props.point, this.props.gps, this.props.a, this.props.b].map((p, i) => p && React.createElement("span", { key: i, className: 'map-dot d' + i, style: { left: pos(p)[0], top: pos(p)[1] } }, ['+', '•', 'A', 'B'][i])),
            error && React.createElement("div", { className: "tile-warning" }, "\u0427\u0430\u0441\u0442\u044C \u043A\u0430\u0440\u0442\u044B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0438\u043D\u0442\u0435\u0440\u043D\u0435\u0442."),
            React.createElement("div", { className: "zoom", onPointerDown: (e) => e.stopPropagation() },
                React.createElement("button", { onClick: () => this.zoom(1), "aria-label": "\u0423\u0432\u0435\u043B\u0438\u0447\u0438\u0442\u044C" }, "+"),
                React.createElement("button", { onClick: () => this.zoom(-1), "aria-label": "\u0423\u043C\u0435\u043D\u044C\u0448\u0438\u0442\u044C" }, "\u2212")),
            React.createElement("a", { className: "attribution", href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noreferrer", onPointerDown: (e) => e.stopPropagation() }, "\u00A9 OpenStreetMap contributors"));
    }
}
class Yandex extends React.Component {
    componentDidMount() {
        try {
            const ym = this.props.ym;
            this.map = new ym.Map(this.el, { center: this.props.focus || CENTER, zoom: 15, controls: ['zoomControl'] }, { suppressMapOpenBlock: true });
            this.map.events.add('click', (e) => this.props.onPick(e.get('coords')));
            this.draw();
        }
        catch {
            this.props.onFail();
        }
    }
    componentDidUpdate(prev) {
        if (!this.map)
            return;
        if (prev.focus !== this.props.focus && this.props.focus)
            this.map.setCenter(this.props.focus, 16);
        this.draw();
        this.map.container.fitToViewport();
    }
    componentWillUnmount() {
        if (this.map)
            this.map.destroy();
    }
    draw() {
        const ym = this.props.ym;
        this.map.geoObjects.removeAll();
        this.props.marks.forEach((m) => { const pin = new ym.Placemark([m.lat, m.lon], { iconContent: symbols[m.status] }, { preset: 'islands#' + ({ red: 'red', yellow: 'yellow', green: 'green' }[m.status]) + 'CircleIcon' }); pin.events.add('click', () => this.props.onMark(m)); this.map.geoObjects.add(pin); });
        [this.props.point, this.props.gps, this.props.a, this.props.b].forEach((p, i) => {
            if (p)
                this.map.geoObjects.add(new ym.Placemark(p, { iconContent: ['+', '•', 'A', 'B'][i] }, { preset: 'islands#blueCircleIcon' }));
        });
        if (this.props.route)
            this.map.geoObjects.add(new ym.Polyline(this.props.route.points, {}, { strokeColor: '#2161c9', strokeWidth: 6 }));
    }
    render() { return React.createElement("div", { className: "yandex", ref: (x) => this.el = x, "aria-label": "\u0418\u043D\u0442\u0435\u0440\u0430\u043A\u0442\u0438\u0432\u043D\u0430\u044F \u043A\u0430\u0440\u0442\u0430 \u042F\u043D\u0434\u0435\u043A\u0441" }); }
}
export function MapView(props) { return props.ym ? React.createElement(Yandex, { ...props }) : React.createElement(OSM, { ...props }); }
