import { CENTER, categories, labels, symbols, api, read, store, id, location, imageFile, nearRoute, distance } from './data.js';
import { MapView, loadYandex, searchPlaces, makeRoutes } from './map.js';
const emptyMark = () => ({ category: categories[0], status: 'red', description: '', photo: '' });
const nav = [['map', '⌖', 'Карта'], ['ai', '✧', 'ИИ-агент'], ['profile', '◉', 'Профиль']];
class App extends React.Component {
    constructor() {
        super(...arguments);
        this.state = { tab: 'map', ym: null, config: null, marks: read('marks', []), queue: read('queue', []), user: read('token', '') ? read('profileCache', null) : null, token: read('token', ''), theme: read('theme', 'light'), font: read('font', 'normal'), needs: read('needs', ''), online: navigator.onLine, toast: '', filter: 'all', categoryFilter: 'all', query: '', results: [], focus: CENTER, gps: null, point: null, pick: '', panel: '', selected: null, form: emptyMark(), a: null, b: null, aText: '', bText: '', routes: [], routeIndex: 0, wheelchair: true, busy: false, chatBusy: false, messages: [], message: '', authMode: 'login', name: '', email: '', password: '', profileName: '', avatar: '', install: null };
        this.syncing = false;
        this.alive = true;
        this.installEvent = (e) => { e.preventDefault(); this.setState({ install: e }); };
        this.connection = () => {
            this.setState({ online: navigator.onLine });
            if (navigator.onLine) {
                this.refresh();
                this.sync();
            }
        };
        this.note = (msg) => { clearTimeout(this.timer); this.setState({ toast: msg }); this.timer = setTimeout(() => this.setState({ toast: '' }), 6500); };
        this.fail = (e) => this.note(e.message || 'Не удалось выполнить действие');
        this.setting = (key, value) => { store(key, value); this.setState({ [key]: value }, () => this.applyTheme()); };
        this.refresh = async () => {
            try {
                const marks = await api('/marks');
                try {
                    store('marks', marks.map((m) => ({ ...m, photo: '' })));
                }
                catch { }
                this.setState((s) => ({ marks, selected: s.selected ? (marks.find((m) => m.id === s.selected.id) || s.selected) : null }));
            }
            catch { }
        };
        this.profile = async () => {
            try {
                const user = await api('/profile');
                store('profileCache', user);
                this.setState({ user, profileName: user.name, avatar: user.avatar });
                this.sync();
            }
            catch (e) {
                if (navigator.onLine)
                    this.note('Не удалось загрузить профиль. При необходимости войдите снова.');
            }
        };
        this.sync = async () => {
            if (this.syncing || !navigator.onLine || !this.state.user)
                return;
            this.syncing = true;
            try {
                for (const entry of read('queue', [])) {
                    if (entry.owner !== this.state.user.id)
                        continue;
                    try {
                        await api('/marks', 'POST', entry.mark);
                        const q = read('queue', []).filter((x) => x.mark.id !== entry.mark.id);
                        store('queue', q);
                        this.setState({ queue: q });
                    }
                    catch (e) {
                        this.note('Отметка осталась в очереди: ' + e.message);
                        break;
                    }
                }
                await this.refresh();
            }
            finally {
                this.syncing = false;
            }
        };
        this.auth = async (e) => {
            e.preventDefault();
            try {
                const s = await api('/' + this.state.authMode, 'POST', { email: this.state.email, password: this.state.password, name: this.state.name });
                store('token', s.token);
                store('profileCache', null);
                this.setState({ token: s.token, user: null, password: '' }, () => this.profile());
                this.note('Вы вошли в AWO');
            }
            catch (e) {
                this.fail(e);
            }
        };
        this.logout = async () => {
            try {
                await api('/logout', 'POST');
            }
            catch { }
            store('token', '');
            store('profileCache', null);
            this.setState({ token: '', user: null, messages: [], email: '', password: '', avatar: '' });
        };
        this.requireUser = () => {
            if (this.state.user)
                return true;
            this.setState({ tab: 'profile' });
            this.note('Войдите в профиль, чтобы продолжить');
            return false;
        };
        this.pick = (p) => {
            const k = this.state.pick;
            if (k === 'a' || k === 'b') {
                this.setState({ [k]: p, [k + 'Text']: p.map(x => x.toFixed(5)).join(', '), pick: '', routes: [] });
            }
            else if (k === 'mark') {
                this.setState({ point: p, pick: '' });
            }
            else { }
        };
        this.gps = async (target) => {
            try {
                const p = await location();
                this.setState({ gps: p, focus: p });
                if (target === 'a')
                    this.setState({ a: p, aText: 'Моё местоположение', routes: [] });
                if (target === 'mark')
                    this.setState({ point: p, pick: '' });
            }
            catch (e) {
                this.fail(e);
            }
        };
        this.search = async (e) => {
            e.preventDefault();
            if (!this.state.query.trim())
                return;
            try {
                const results = await searchPlaces(this.state.query, this.state.ym);
                this.setState({ results });
                if (!results.length)
                    this.note('Ничего не найдено');
            }
            catch (e) {
                this.fail(e);
            }
        };
        this.startMark = () => {
            if (this.requireUser())
                this.setState({ panel: 'mark', selected: null, pick: 'mark', point: null, form: emptyMark() });
        };
        this.submitMark = async (e) => {
            e.preventDefault();
            const s = this.state;
            if (!s.point)
                return this.note('Укажите точку на карте');
            if (!this.requireUser())
                return;
            if (!(s.point[0] >= 55.70 && s.point[0] <= 55.77 && s.point[1] >= 37.82 && s.point[1] <= 38.00))
                return this.note('Выберите точку в рабочей зоне Новокосино');
            const mark = { ...s.form, id: id(), lat: s.point[0], lon: s.point[1] };
            try {
                const queue = [...read('queue', []), { owner: s.user.id, mark }];
                store('queue', queue);
                this.setState({ queue, panel: '', pick: '', point: null }, () => this.sync());
                this.note(navigator.onLine ? 'Отметка добавлена в очередь публикации' : 'Отметка сохранена. Отправим при подключении.');
            }
            catch {
                this.note('Не хватило места в браузере. Попробуйте без фото.');
            }
        };
        this.vote = async (kind) => {
            if (!this.requireUser())
                return;
            try {
                await api('/marks/' + this.state.selected.id + '/' + kind, 'POST');
                await this.refresh();
                this.note(kind === 'confirm' ? 'Подтверждение учтено' : 'Жалоба учтена');
            }
            catch (e) {
                this.fail(e);
            }
        };
        this.resolve = async (value) => {
            const parts = value.split(',').map(x => Number(x.trim()));
            if (parts.length === 2 && parts.every(Number.isFinite) && Math.abs(parts[0]) <= 90 && Math.abs(parts[1]) <= 180)
                return parts;
            const found = await searchPlaces(value, this.state.ym);
            if (!found.length)
                throw Error('Адрес не найден: ' + value);
            return found[0].point;
        };
        this.build = async (e) => {
            e.preventDefault();
            const s = this.state;
            this.setState({ busy: true, routes: [] });
            try {
                const a = s.a || await this.resolve(s.aText), b = s.b || await this.resolve(s.bText);
                const routes = await makeRoutes(a, b, s.ym);
                routes.forEach(r => r.near = nearRoute(r, this.state.marks));
                routes.sort((x, y) => s.wheelchair ? (x.near.length - y.near.length || x.seconds - y.seconds) : x.seconds - y.seconds);
                this.setState({ a, b, routes, routeIndex: 0, focus: routes[0].points[Math.floor(routes[0].points.length / 2)], pick: '' });
            }
            catch (e) {
                this.fail(e);
            }
            finally {
                this.setState({ busy: false });
            }
        };
        this.save = async (kind, data, key) => {
            if (!this.requireUser())
                return;
            try {
                await api('/saved/' + kind, 'PUT', { id: key, data });
                await this.profile();
                this.note('Сохранено');
            }
            catch (e) {
                this.fail(e);
            }
        };
        this.remove = async (kind, key) => {
            try {
                await api('/saved/' + kind + '/' + encodeURIComponent(key), 'DELETE');
                await this.profile();
            }
            catch (e) {
                this.fail(e);
            }
        };
        this.send = async (e) => {
            e.preventDefault();
            const s = this.state, msg = s.message.trim();
            if (!msg || s.chatBusy)
                return;
            if (!this.requireUser())
                return;
            this.setState({ message: '', chatBusy: true, messages: [...s.messages, { role: 'user', content: msg }] });
            try {
                const r = s.routes[s.routeIndex];
                const ans = await api('/chat', 'POST', { message: msg, history: s.messages.slice(-12), needs: s.needs, route: r ? { meters: r.meters, seconds: r.seconds, near: r.near?.map((m) => ({ category: m.category, lat: m.lat, lon: m.lon })) } : null });
                this.setState((st) => ({ messages: [...st.messages, { role: 'assistant', content: ans.reply }] }));
            }
            catch (e) {
                this.note(e.message);
                this.setState({ message: msg, messages: s.messages });
            }
            finally {
                this.setState({ chatBusy: false });
            }
        };
        this.formSet = (key, val) => this.setState((s) => ({ form: { ...s.form, [key]: val } }));
        this.switchTab = (tab) => this.setState({ tab, pick: '' });
    }
    componentDidMount() {
        this.applyTheme();
        this.refresh();
        if (this.state.token)
            this.profile();
        api('/config').then(c => {
            this.setState({ config: c });
            if (c.yandexKey)
                loadYandex(c.yandexKey).then(ym => this.setState({ ym })).catch(() => this.note('Яндекс недоступен. Используется OSM.'));
        }).catch(() => { });
        window.addEventListener('online', this.connection);
        window.addEventListener('offline', this.connection);
        window.addEventListener('beforeinstallprompt', this.installEvent);
        this.poll = setInterval(() => {
            if (navigator.onLine) {
                this.refresh();
                this.sync();
            }
        }, 15000);
        this.sync();
    }
    componentWillUnmount() { this.alive = false; clearInterval(this.poll); clearTimeout(this.timer); window.removeEventListener('online', this.connection); window.removeEventListener('offline', this.connection); window.removeEventListener('beforeinstallprompt', this.installEvent); }
    applyTheme() { document.documentElement.dataset.theme = this.state.theme; document.documentElement.dataset.font = this.state.font; }
    render() {
        const s = this.state;
        const pending = s.queue.filter((x) => x.owner === s.user?.id).map((x) => ({ ...x.mark, pending: true }));
        const all = [...s.marks, ...pending.filter((m) => !s.marks.some((x) => x.id === m.id))];
        const visible = all.filter((m) => (s.filter === 'all' || m.status === s.filter) && (s.categoryFilter === 'all' || m.category === s.categoryFilter));
        const route = s.routes[s.routeIndex];
        const selected = s.selected;
        return React.createElement("div", { className: "app" },
            React.createElement("aside", { className: "sidebar" },
                React.createElement("div", { className: "brand" },
                    React.createElement("div", { className: "logo" },
                        "A",
                        React.createElement("span", null, "W"),
                        "O"),
                    React.createElement("div", null,
                        React.createElement("strong", null, "AWO"),
                        React.createElement("small", null, "\u0420\u0430\u0439\u043E\u043D \u0431\u0435\u0437 \u043F\u0440\u0435\u043F\u044F\u0442\u0441\u0442\u0432\u0438\u0439"))),
                React.createElement("div", { className: "nav" }, nav.map(([key, icon, label]) => React.createElement("button", { key: key, className: s.tab === key ? 'active' : '', onClick: () => this.switchTab(key), "aria-current": s.tab === key ? 'page' : undefined },
                    React.createElement("span", null, icon),
                    label))),
                React.createElement("div", { className: "side-bottom" },
                    React.createElement("span", { className: 'online ' + (s.online ? '' : 'offline') }),
                    s.online ? 'На связи' : 'Офлайн',
                    React.createElement("small", null, "\u041D\u043E\u0432\u043E\u043A\u043E\u0441\u0438\u043D\u043E \u00B7 \u041C\u043E\u0441\u043A\u0432\u0430"))),
            React.createElement("main", null,
                React.createElement("header", null,
                    React.createElement("div", null,
                        React.createElement("div", { className: "eyebrow" }, "AWO / \u041C\u041E\u0421\u041A\u0412\u0410"),
                        React.createElement("h1", null, s.tab === 'map' ? 'Карта доступности' : s.tab === 'ai' ? 'AWO AI' : 'Мой профиль')),
                    React.createElement("button", { className: "icon-btn", "aria-label": "\u041F\u0435\u0440\u0435\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0442\u0435\u043C\u0443", onClick: () => this.setting('theme', s.theme === 'light' ? 'dark' : 'light') }, s.theme === 'light' ? '☾' : '☀')),
                !s.online && React.createElement("div", { className: "offline-banner" }, "\u041D\u0435\u0442 \u0438\u043D\u0442\u0435\u0440\u043D\u0435\u0442\u0430. \u0421\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B, \u043D\u043E\u0432\u044B\u0435 \u043E\u0442\u043C\u0435\u0442\u043A\u0438 \u0436\u0434\u0443\u0442 \u0441\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0430\u0446\u0438\u0438."),
                s.tab === 'map' && React.createElement("div", { className: "map-layout" },
                    React.createElement("div", { className: "map-main" },
                        React.createElement("form", { className: "search", onSubmit: this.search },
                            React.createElement("span", null, "\u2315"),
                            React.createElement("input", { "aria-label": "\u041F\u043E\u0438\u0441\u043A \u0430\u0434\u0440\u0435\u0441\u0430", placeholder: "\u0423\u043B\u0438\u0446\u0430, \u0430\u0434\u0440\u0435\u0441 \u0438\u043B\u0438 \u043E\u0440\u0433\u0430\u043D\u0438\u0437\u0430\u0446\u0438\u044F", value: s.query, onChange: (e) => this.setState({ query: e.target.value }) }),
                            React.createElement("button", { type: "submit", className: "secondary" }, "\u041D\u0430\u0439\u0442\u0438")),
                        s.results.length > 0 && React.createElement("div", { className: "results" },
                            s.results.map((r, i) => React.createElement("button", { key: i, onClick: () => this.setState({ focus: r.point, results: [], query: r.name }) }, r.name)),
                            React.createElement("button", { onClick: () => this.setState({ results: [] }) }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C")),
                        React.createElement("div", { className: "filters" }, [['all', 'Все'], ['red', '! Препятствия'], ['yellow', '~ Частично'], ['green', '✓ Доступно']].map(([k, l]) => React.createElement("button", { key: k, className: 'chip ' + (s.filter === k ? 'chosen' : ''), onClick: () => this.setState({ filter: k }) }, l))),
                        React.createElement("div", { className: "map-wrap" },
                            React.createElement(MapView, { ym: s.ym, onFail: () => this.setState({ ym: null }), focus: s.focus, marks: visible, point: s.point, gps: s.gps, a: s.a, b: s.b, route: route, onPick: this.pick, onMark: (m) => this.setState({ selected: m, panel: 'detail', pick: '' }) }),
                            React.createElement("div", { className: "map-label" },
                                React.createElement("span", { className: "online" }),
                                " \u041D\u043E\u0432\u043E\u043A\u043E\u0441\u0438\u043D\u043E ",
                                React.createElement("small", null, s.ym ? 'Яндекс Карты' : 'OpenStreetMap')),
                            React.createElement("button", { className: "locate", "aria-label": "\u041C\u043E\u0451 \u043C\u0435\u0441\u0442\u043E\u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435", onClick: () => this.gps() }, "\u2316"),
                            s.pick && React.createElement("div", { className: "pick-hint" },
                                "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u043D\u0430 \u043A\u0430\u0440\u0442\u0443, \u0447\u0442\u043E\u0431\u044B \u0432\u044B\u0431\u0440\u0430\u0442\u044C ",
                                s.pick === 'mark' ? 'место отметки' : s.pick === 'a' ? 'начало' : 'конец',
                                " ",
                                React.createElement("button", { onClick: () => this.setState({ pick: '' }) }, "\u00D7"))),
                        React.createElement("div", { className: "map-actions" },
                            React.createElement("button", { className: "primary", onClick: this.startMark }, "\uFF0B \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043E\u0442\u043C\u0435\u0442\u043A\u0443"),
                            React.createElement("button", { className: "secondary", onClick: () => this.setState({ panel: 'route', pick: '', selected: null }) }, "\u2197 \u041C\u0430\u0440\u0448\u0440\u0443\u0442"))),
                    React.createElement("section", { className: "panel" },
                        React.createElement("div", { className: "panel-head" },
                            React.createElement("div", null,
                                React.createElement("div", { className: "eyebrow" }, "\u041D\u041E\u0412\u041E\u041A\u041E\u0421\u0418\u041D\u041E"),
                                React.createElement("h2", null, s.panel === 'route' ? 'Навигатор' : s.panel === 'mark' ? 'Новая отметка' : s.panel === 'detail' ? 'Об объекте' : 'Обзор района')),
                            s.panel && React.createElement("button", { className: "icon-btn", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C", onClick: () => this.setState({ panel: '', selected: null, pick: '' }) }, "\u00D7")),
                        s.panel === 'mark' ? React.createElement("form", { className: "stack", onSubmit: this.submitMark },
                            React.createElement("label", null,
                                "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F",
                                React.createElement("select", { value: s.form.category, onChange: (e) => this.setState((st) => ({ form: { ...st.form, category: e.target.value, status: categories.indexOf(e.target.value) < 8 ? 'red' : 'green' } })) }, categories.map(c => React.createElement("option", { key: c }, c)))),
                            React.createElement("label", null,
                                "\u0414\u043E\u0441\u0442\u0443\u043F\u043D\u043E\u0441\u0442\u044C",
                                React.createElement("select", { value: s.form.status, onChange: (e) => this.formSet('status', e.target.value) }, Object.entries(labels).filter(([k]) => k === 'yellow' || (categories.indexOf(s.form.category) < 8 ? k === 'red' : k === 'green')).map(([k, v]) => React.createElement("option", { key: k, value: k }, v)))),
                            React.createElement("button", { type: "button", className: "secondary", onClick: () => this.setState({ pick: 'mark' }) },
                                "\u2316 ",
                                s.point ? s.point.map((v) => v.toFixed(5)).join(', ') : 'Выбрать точку на карте'),
                            React.createElement("button", { type: "button", className: "secondary", onClick: () => this.gps('mark') }, "\u041C\u043E\u0451 \u043C\u0435\u0441\u0442\u043E\u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435"),
                            React.createElement("label", null,
                                "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435",
                                React.createElement("textarea", { maxLength: 600, placeholder: "\u0427\u0442\u043E \u043C\u0435\u0448\u0430\u0435\u0442 \u0438\u043B\u0438 \u043F\u043E\u043C\u043E\u0433\u0430\u0435\u0442 \u043F\u0440\u043E\u0439\u0442\u0438?", value: s.form.description, onChange: (e) => this.formSet('description', e.target.value) })),
                            React.createElement("label", null,
                                "\u0424\u043E\u0442\u043E (\u043D\u0435\u043E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E)",
                                React.createElement("input", { type: "file", accept: "image/*", onChange: (e) => {
                                        if (e.target.files[0])
                                            imageFile(e.target.files[0]).then(x => this.formSet('photo', x)).catch(this.fail);
                                    } })),
                            s.form.photo && React.createElement("img", { className: "photo", src: s.form.photo, alt: "\u0424\u043E\u0442\u043E \u043E\u0442\u043C\u0435\u0442\u043A\u0438" }),
                            React.createElement("small", null, "\u041D\u0435 \u0441\u043D\u0438\u043C\u0430\u0439\u0442\u0435 \u043B\u0438\u0446\u0430, \u043D\u043E\u043C\u0435\u0440\u0430 \u043C\u0430\u0448\u0438\u043D \u0438 \u043B\u0438\u0447\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435."),
                            React.createElement("button", { className: "primary" }, "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C")) : s.panel === 'route' ? React.createElement("form", { className: "stack", onSubmit: this.build },
                            ['a', 'b'].map((k, i) => React.createElement("div", { key: k },
                                React.createElement("label", null,
                                    i ? 'Куда' : 'Откуда',
                                    React.createElement("input", { required: true, value: s[k + 'Text'], placeholder: "\u0410\u0434\u0440\u0435\u0441 \u0438\u043B\u0438 \u043A\u043E\u043E\u0440\u0434\u0438\u043D\u0430\u0442\u044B", onChange: (e) => this.setState({ [k + 'Text']: e.target.value, [k]: null, routes: [] }) })),
                                React.createElement("button", { type: "button", className: "text-btn", onClick: () => this.setState({ pick: k }) }, "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u043D\u0430 \u043A\u0430\u0440\u0442\u0435"),
                                !i && React.createElement("button", { type: "button", className: "text-btn", onClick: () => this.gps('a') }, "\u041C\u043E\u0439 GPS"))),
                            React.createElement("label", { className: "check" },
                                React.createElement("input", { type: "checkbox", checked: s.wheelchair, onChange: (e) => this.setState({ wheelchair: e.target.checked, routes: [] }) }),
                                " \u0420\u0435\u0436\u0438\u043C \u0438\u043D\u0432\u0430\u043B\u0438\u0434\u043D\u043E\u0439 \u043A\u043E\u043B\u044F\u0441\u043A\u0438"),
                            React.createElement("button", { className: "primary", disabled: s.busy }, s.busy ? 'Строим маршрут…' : 'Построить маршрут'),
                            React.createElement("div", { className: "notice" }, "\u0414\u043E\u0441\u0442\u0443\u043F\u043D\u043E\u0441\u0442\u044C \u043D\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0430. \u0418\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0435 \u043F\u0440\u0435\u043F\u044F\u0442\u0441\u0442\u0432\u0438\u044F \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u044E\u0442\u0441\u044F \u0432 \u043F\u0440\u0435\u0434\u0435\u043B\u0430\u0445 35 \u043C \u043E\u0442 \u043B\u0438\u043D\u0438\u0438 \u043F\u0443\u0442\u0438. \u0412\u0440\u0435\u043C\u044F \u043E\u0440\u0438\u0435\u043D\u0442\u0438\u0440\u043E\u0432\u043E\u0447\u043D\u043E\u0435."),
                            s.routes.map((r, i) => React.createElement("button", { type: "button", className: 'route-option ' + (i === s.routeIndex ? 'chosen' : ''), key: i, onClick: () => this.setState({ routeIndex: i, focus: r.points[Math.floor(r.points.length / 2)] }) },
                                React.createElement("strong", null,
                                    distance(r.meters),
                                    " \u00B7 ",
                                    Math.ceil(r.seconds / 60),
                                    " \u043C\u0438\u043D"),
                                React.createElement("small", null,
                                    i === 0 ? 'Приоритетный · ' : '',
                                    r.near?.length || 0,
                                    " \u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0445 \u043F\u0440\u0435\u043F\u044F\u0442\u0441\u0442\u0432\u0438\u0439 \u0440\u044F\u0434\u043E\u043C"))),
                            route && React.createElement("div", { className: "stack" },
                                route.near?.map((m) => React.createElement("button", { key: m.id, type: "button", className: "mark-row", onClick: () => this.setState({ focus: [m.lat, m.lon], selected: m, panel: 'detail' }) }, m.category)),
                                React.createElement("button", { type: "button", className: "secondary", onClick: () => this.save('route', { title: s.aText + ' → ' + s.bText, a: s.a, b: s.b, aText: s.aText, bText: s.bText }, id()) }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043C\u0430\u0440\u0448\u0440\u0443\u0442"))) : s.panel === 'detail' && selected ? React.createElement("div", { className: "stack" },
                            React.createElement("span", { className: 'status ' + selected.status },
                                symbols[selected.status],
                                " ",
                                labels[selected.status]),
                            React.createElement("h3", null, selected.category),
                            React.createElement("p", null, selected.description || 'Описание не добавлено'),
                            selected.photo && React.createElement("img", { className: "photo", src: selected.photo, alt: "\u0424\u043E\u0442\u043E \u043E\u0431\u044A\u0435\u043A\u0442\u0430" }),
                            React.createElement("small", null, selected.pending ? 'Ожидает синхронизации' : `Подтверждений: ${selected.confirmations || 0} · Жалоб: ${selected.reports || 0}`),
                            React.createElement("small", null, "\u041F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u0441\u043A\u0430\u044F \u0438\u043D\u0444\u043E\u0440\u043C\u0430\u0446\u0438\u044F, \u043D\u0435 \u043E\u0444\u0438\u0446\u0438\u0430\u043B\u044C\u043D\u0430\u044F \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0430."),
                            !selected.pending && React.createElement(React.Fragment, null,
                                React.createElement("button", { className: "secondary", onClick: () => this.vote('confirm') }, "\u2713 \u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u0430\u043A\u0442\u0443\u0430\u043B\u044C\u043D\u043E\u0441\u0442\u044C"),
                                React.createElement("button", { className: "secondary", onClick: () => this.vote('report') }, "! \u041F\u043E\u0436\u0430\u043B\u043E\u0432\u0430\u0442\u044C\u0441\u044F"),
                                React.createElement("button", { className: "secondary", onClick: () => this.save('place', { title: selected.category, point: [selected.lat, selected.lon] }, selected.id) }, "\u2661 \u0412 \u0438\u0437\u0431\u0440\u0430\u043D\u043D\u043E\u0435")),
                            React.createElement("button", { className: "primary", onClick: () => this.setState({ panel: 'route', b: [selected.lat, selected.lon], bText: selected.category, routes: [] }) }, "\u041C\u0430\u0440\u0448\u0440\u0443\u0442 \u0441\u044E\u0434\u0430")) : React.createElement(React.Fragment, null,
                            React.createElement("p", { className: "muted" }, "\u0413\u043E\u0440\u043E\u0434, \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0439 \u043A\u0430\u0436\u0434\u043E\u043C\u0443. \u041D\u0430\u0439\u0434\u0438\u0442\u0435 \u0443\u0434\u043E\u0431\u043D\u044B\u0439 \u043F\u0443\u0442\u044C \u0438\u043B\u0438 \u043F\u043E\u043C\u043E\u0433\u0438\u0442\u0435 \u0434\u0440\u0443\u0433\u0438\u043C, \u0434\u043E\u0431\u0430\u0432\u0438\u0432 \u043E\u0442\u043C\u0435\u0442\u043A\u0443."),
                            React.createElement("div", { className: "stats" }, [['red', 'Препятствия'], ['yellow', 'Частично'], ['green', 'Доступно']].map(([k, v]) => React.createElement("div", { key: k },
                                React.createElement("span", { className: 'status ' + k }, symbols[k]),
                                React.createElement("strong", null, all.filter((m) => m.status === k).length),
                                React.createElement("small", null, v)))),
                            React.createElement("label", null,
                                "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F",
                                React.createElement("select", { value: s.categoryFilter, onChange: (e) => this.setState({ categoryFilter: e.target.value }) },
                                    React.createElement("option", { value: "all" }, "\u0412\u0441\u0435 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438"),
                                    categories.map(c => React.createElement("option", { key: c }, c)))),
                            React.createElement("h3", null, "\u041E\u0442\u043C\u0435\u0442\u043A\u0438 \u0440\u0430\u0439\u043E\u043D\u0430"),
                            visible.length ? visible.map((m) => React.createElement("button", { key: m.id, className: "mark-row", onClick: () => this.setState({ selected: m, panel: 'detail', focus: [m.lat, m.lon] }) },
                                React.createElement("span", { className: 'status ' + m.status }, symbols[m.status]),
                                React.createElement("span", null,
                                    m.category,
                                    React.createElement("small", null, m.pending ? 'Ожидает отправки' : m.description || 'Пользовательская отметка')),
                                "\u203A")) : React.createElement("div", { className: "empty" },
                                React.createElement("span", null, "\u2316"),
                                React.createElement("strong", null, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u043E\u0442\u043C\u0435\u0442\u043E\u043A"),
                                React.createElement("small", null, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0440\u0435\u0430\u043B\u044C\u043D\u044B\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0435\u0439."))))),
                s.tab === 'ai' && React.createElement("section", { className: "chat page-card" },
                    React.createElement("div", { className: "chat-top" },
                        React.createElement("div", { className: "ai-logo" }, "\u2727"),
                        React.createElement("div", null,
                            React.createElement("h2", null, "AWO AI"),
                            React.createElement("small", null, s.config?.ai ? 'Помощник по доступности' : 'Модель ещё не подключена'))),
                    React.createElement("div", { className: "messages" },
                        !s.messages.length && React.createElement("div", { className: "welcome" },
                            React.createElement("h2", null, "\u0427\u0435\u043C \u043F\u043E\u043C\u043E\u0447\u044C?"),
                            React.createElement("p", null, "\u0421\u043F\u0440\u043E\u0441\u0438\u0442\u0435 \u043E \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E\u0441\u0442\u0438 \u0440\u0430\u0439\u043E\u043D\u0430, \u043E\u0442\u043C\u0435\u0442\u043A\u0430\u0445 \u0438\u043B\u0438 \u043F\u043E\u0441\u0442\u0440\u043E\u0435\u043D\u043D\u043E\u043C \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u0435."),
                            ['Какие препятствия известны в районе?', 'Как добавить отметку?', 'Помоги оценить мой маршрут'].map(q => React.createElement("button", { className: "secondary", key: q, onClick: () => this.setState({ message: q }) }, q))),
                        s.messages.map((m, i) => React.createElement("div", { key: i, className: 'bubble ' + m.role }, m.content)),
                        s.chatBusy && React.createElement("div", { className: "bubble assistant" }, "\u041E\u0431\u0440\u0430\u0431\u0430\u0442\u044B\u0432\u0430\u0435\u043C \u0437\u0430\u043F\u0440\u043E\u0441\u2026")),
                    React.createElement("form", { className: "chat-form", onSubmit: this.send },
                        React.createElement("input", { maxLength: 2000, placeholder: "\u041D\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u2026", "aria-label": "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", value: s.message, onChange: (e) => this.setState({ message: e.target.value }) }),
                        React.createElement("button", { className: "primary", disabled: s.chatBusy || !s.message.trim() }, "\u2191")),
                    React.createElement("small", null, "\u0418\u0418 \u043C\u043E\u0436\u0435\u0442 \u043E\u0448\u0438\u0431\u0430\u0442\u044C\u0441\u044F. \u041D\u0435 \u043F\u0435\u0440\u0435\u0434\u0430\u0432\u0430\u0439\u0442\u0435 \u043B\u0438\u0447\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435.")),
                s.tab === 'profile' && React.createElement("div", { className: "profile-grid" },
                    React.createElement("section", { className: "page-card stack" }, s.user ? React.createElement(React.Fragment, null,
                        React.createElement("div", { className: "profile-intro" },
                            s.avatar ? React.createElement("img", { src: s.avatar, alt: "\u0410\u0432\u0430\u0442\u0430\u0440" }) : React.createElement("span", { className: "avatar" }, s.user.name[0].toUpperCase()),
                            React.createElement("div", null,
                                React.createElement("h2", null, s.user.name),
                                React.createElement("small", null, "\u0423\u0447\u0430\u0441\u0442\u043D\u0438\u043A AWO"))),
                        React.createElement("label", null,
                            "\u0418\u043C\u044F",
                            React.createElement("input", { value: s.profileName, maxLength: 60, onChange: (e) => this.setState({ profileName: e.target.value }) })),
                        React.createElement("label", null,
                            "\u0410\u0432\u0430\u0442\u0430\u0440",
                            React.createElement("input", { type: "file", accept: "image/*", onChange: (e) => {
                                    if (e.target.files[0])
                                        imageFile(e.target.files[0]).then(x => this.setState({ avatar: x })).catch(this.fail);
                                } })),
                        React.createElement("button", { className: "primary", onClick: async () => {
                                try {
                                    await api('/profile', 'PUT', { name: s.profileName, avatar: s.avatar });
                                    await this.profile();
                                    this.note('Профиль обновлён');
                                }
                                catch (e) {
                                    this.fail(e);
                                }
                            } }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043F\u0440\u043E\u0444\u0438\u043B\u044C"),
                        React.createElement("button", { className: "secondary", onClick: this.logout }, "\u0412\u044B\u0439\u0442\u0438")) : React.createElement("form", { className: "stack", onSubmit: this.auth },
                        React.createElement("h2", null, s.authMode === 'login' ? 'Вход в AWO' : 'Регистрация'),
                        s.authMode === 'register' && React.createElement("label", null,
                            "\u0418\u043C\u044F",
                            React.createElement("input", { required: true, maxLength: 60, value: s.name, onChange: (e) => this.setState({ name: e.target.value }) })),
                        React.createElement("label", null,
                            "\u041F\u043E\u0447\u0442\u0430",
                            React.createElement("input", { type: "email", required: true, value: s.email, onChange: (e) => this.setState({ email: e.target.value }) })),
                        React.createElement("label", null,
                            "\u041F\u0430\u0440\u043E\u043B\u044C",
                            React.createElement("input", { type: "password", required: true, minLength: 8, value: s.password, onChange: (e) => this.setState({ password: e.target.value }) })),
                        React.createElement("button", { className: "primary" }, s.authMode === 'login' ? 'Войти' : 'Создать аккаунт'),
                        React.createElement("button", { type: "button", className: "text-btn", onClick: () => this.setState({ authMode: s.authMode === 'login' ? 'register' : 'login' }) }, s.authMode === 'login' ? 'Создать аккаунт' : 'Уже есть аккаунт'))),
                    React.createElement("section", { className: "page-card stack" },
                        React.createElement("h2", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438"),
                        React.createElement("label", null,
                            "\u0422\u0435\u043C\u0430",
                            React.createElement("select", { value: s.theme, onChange: (e) => this.setting('theme', e.target.value) },
                                React.createElement("option", { value: "light" }, "\u0421\u0432\u0435\u0442\u043B\u0430\u044F"),
                                React.createElement("option", { value: "dark" }, "\u0422\u0451\u043C\u043D\u0430\u044F"))),
                        React.createElement("label", null,
                            "\u0420\u0430\u0437\u043C\u0435\u0440 \u0442\u0435\u043A\u0441\u0442\u0430",
                            React.createElement("select", { value: s.font, onChange: (e) => this.setting('font', e.target.value) },
                                React.createElement("option", { value: "normal" }, "\u041E\u0431\u044B\u0447\u043D\u044B\u0439"),
                                React.createElement("option", { value: "large" }, "\u041A\u0440\u0443\u043F\u043D\u044B\u0439"))),
                        React.createElement("label", null,
                            "\u041F\u0440\u0435\u0434\u043F\u043E\u0447\u0442\u0435\u043D\u0438\u044F \u0434\u043B\u044F \u0418\u0418",
                            React.createElement("textarea", { maxLength: 300, placeholder: "\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0438\u0437\u0431\u0435\u0433\u0430\u0442\u044C \u043B\u0435\u0441\u0442\u043D\u0438\u0446. \u0411\u0435\u0437 \u043B\u0438\u0447\u043D\u044B\u0445 \u0434\u0430\u043D\u043D\u044B\u0445.", value: s.needs, onChange: (e) => this.setting('needs', e.target.value) })),
                        React.createElement("button", { className: "secondary", onClick: async () => {
                                if (s.install) {
                                    await s.install.prompt();
                                    this.setState({ install: null });
                                }
                                else
                                    this.note('iPhone: Safari → Поделиться → На экран «Домой». На других устройствах — меню браузера → Установить.');
                            } }, "\u0423\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435"),
                        React.createElement("small", null,
                            "\u041E\u0444\u043B\u0430\u0439\u043D: ",
                            pending.length,
                            " \u043E\u0442\u043C\u0435\u0442\u043E\u043A \u0432 \u043E\u0447\u0435\u0440\u0435\u0434\u0438."),
                        React.createElement("button", { className: "secondary", onClick: () => { this.sync(); this.refresh(); } }, "\u0421\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0438\u0440\u043E\u0432\u0430\u0442\u044C")),
                    s.user && React.createElement("section", { className: "page-card stack wide" },
                        React.createElement("h2", null, "\u041C\u043E\u0438 \u043E\u0442\u043C\u0435\u0442\u043A\u0438"),
                        all.filter((m) => m.user_id === s.user.id || m.pending).map((m) => React.createElement("button", { key: m.id, className: "mark-row", onClick: () => this.setState({ tab: 'map', panel: 'detail', selected: m, focus: [m.lat, m.lon] }) },
                            m.category,
                            " ",
                            m.pending ? '· в очереди' : '')),
                        !all.some((m) => m.user_id === s.user.id || m.pending) && React.createElement("p", { className: "muted" }, "\u041F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442\u043E."),
                        React.createElement("h2", null, "\u0418\u0437\u0431\u0440\u0430\u043D\u043D\u043E\u0435 \u0438 \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u044B"),
                        s.user.saved.map((x) => React.createElement("div", { key: x.kind + x.id, className: "saved-row" },
                            React.createElement("button", { className: "mark-row", onClick: () => x.kind === 'place' ? this.setState({ tab: 'map', focus: x.data.point, panel: '' }) : this.setState({ tab: 'map', panel: 'route', a: x.data.a, b: x.data.b, aText: x.data.aText, bText: x.data.bText, routes: [] }) }, x.data.title),
                            React.createElement("button", { className: "icon-btn", "aria-label": "\u0423\u0434\u0430\u043B\u0438\u0442\u044C", onClick: () => this.remove(x.kind, x.id) }, "\u00D7"))),
                        !s.user.saved.length && React.createElement("p", { className: "muted" }, "\u041F\u043E\u043A\u0430 \u043D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u043E.")))),
            s.toast && React.createElement("div", { className: "toast", role: "status" },
                s.toast,
                React.createElement("button", { onClick: () => this.setState({ toast: '' }), "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435" }, "\u00D7")));
    }
}
ReactDOM.render(React.createElement(App, null), document.getElementById('root'));
if ('serviceWorker' in navigator)
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => { }));
