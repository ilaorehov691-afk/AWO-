import { CENTER, Point, Mark, Route, categories, labels, symbols, api, read, store, id, location, imageFile, nearRoute, distance } from './data.js';
import { MapView, loadYandex, searchPlaces, makeRoutes } from './map.js';
const emptyMark = () => ({ category: categories[0], status: 'red', description: '', photo: '' });
const nav = [['map', '⌖', 'Карта'], ['ai', '✧', 'ИИ-агент'], ['profile', '◉', 'Профиль']];
class App extends React.Component {
    state: any = { tab: 'map', ym: null, config: null, marks: read('marks', []), queue: read('queue', []), user: read('token', '') ? read('profileCache', null) : null, token: read('token', ''), theme: read('theme', 'light'), font: read('font', 'normal'), needs: read('needs', ''), online: navigator.onLine, toast: '', filter: 'all', categoryFilter: 'all', query: '', results: [], focus: CENTER, gps: null, point: null, pick: '', panel: '', selected: null, form: emptyMark(), a: null, b: null, aText: '', bText: '', routes: [], routeIndex: 0, wheelchair: true, busy: false, chatBusy: false, messages: [], message: '', authMode: 'login', name: '', email: '', password: '', profileName: '', avatar: '', install: null };
    timer: any;
    poll: any;
    syncing = false;
    alive = true;
    componentDidMount() { this.applyTheme(); this.refresh(); if (this.state.token)
        this.profile(); api('/config').then(c => { this.setState({ config: c }); if (c.yandexKey)
        loadYandex(c.yandexKey).then(ym => this.setState({ ym })).catch(() => this.note('Яндекс недоступен. Используется OSM.')); }).catch(() => { }); window.addEventListener('online', this.connection); window.addEventListener('offline', this.connection); window.addEventListener('beforeinstallprompt', this.installEvent); this.poll = setInterval(() => { if (navigator.onLine) {
        this.refresh();
        this.sync();
    } }, 15000); this.sync(); }
    componentWillUnmount() { this.alive = false; clearInterval(this.poll); clearTimeout(this.timer); window.removeEventListener('online', this.connection); window.removeEventListener('offline', this.connection); window.removeEventListener('beforeinstallprompt', this.installEvent); }
    installEvent = (e: any) => { e.preventDefault(); this.setState({ install: e }); };
    connection = () => { this.setState({ online: navigator.onLine }); if (navigator.onLine) {
        this.refresh();
        this.sync();
    } };
    note = (msg: string) => { clearTimeout(this.timer); this.setState({ toast: msg }); this.timer = setTimeout(() => this.setState({ toast: '' }), 6500); };
    fail = (e: any) => this.note(e.message || 'Не удалось выполнить действие');
    applyTheme() { document.documentElement.dataset.theme = this.state.theme; document.documentElement.dataset.font = this.state.font; }
    setting = (key: string, value: any) => { store(key, value); this.setState({ [key]: value }, () => this.applyTheme()); };
    refresh = async () => { try {
        const marks = await api('/marks');
        try {
            store('marks', marks.map((m: Mark) => ({ ...m, photo: '' })));
        }
        catch { }
        this.setState((s: any) => ({ marks, selected: s.selected ? (marks.find((m: Mark) => m.id === s.selected.id) || s.selected) : null }));
    }
    catch { } };
    profile = async () => { try {
        const user = await api('/profile');
        store('profileCache', user);
        this.setState({ user, profileName: user.name, avatar: user.avatar });
        this.sync();
    }
    catch (e) {
        if (navigator.onLine)
            this.note('Не удалось загрузить профиль. При необходимости войдите снова.');
    } };
    sync = async () => { if (this.syncing || !navigator.onLine || !this.state.user)
        return; this.syncing = true; try {
        for (const entry of read('queue', [])) {
            if (entry.owner !== this.state.user.id)
                continue;
            try {
                await api('/marks', 'POST', entry.mark);
                const q = read('queue', []).filter((x: any) => x.mark.id !== entry.mark.id);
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
    } };
    auth = async (e: any) => { e.preventDefault(); try {
        const s = await api('/' + this.state.authMode, 'POST', { email: this.state.email, password: this.state.password, name: this.state.name });
        store('token', s.token);
        store('profileCache', null);
        this.setState({ token: s.token, user: null, password: '' }, () => this.profile());
        this.note('Вы вошли в AWO');
    }
    catch (e) {
        this.fail(e);
    } };
    logout = async () => { try {
        await api('/logout', 'POST');
    }
    catch { } store('token', ''); store('profileCache', null); this.setState({ token: '', user: null, messages: [], email: '', password: '', avatar: '' }); };
    requireUser = () => { if (this.state.user)
        return true; this.setState({ tab: 'profile' }); this.note('Войдите в профиль, чтобы продолжить'); return false; };
    pick = (p: Point) => { const k = this.state.pick; if (k === 'a' || k === 'b') {
        this.setState({ [k]: p, [k + 'Text']: p.map(x => x.toFixed(5)).join(', '), pick: '', routes: [] });
    }
    else if (k === 'mark') {
        this.setState({ point: p, pick: '' });
    }
    else { } };
    gps = async (target?: string) => { try {
        const p = await location();
        this.setState({ gps: p, focus: p });
        if (target === 'a')
            this.setState({ a: p, aText: 'Моё местоположение', routes: [] });
        if (target === 'mark')
            this.setState({ point: p, pick: '' });
    }
    catch (e) {
        this.fail(e);
    } };
    search = async (e: any) => { e.preventDefault(); if (!this.state.query.trim())
        return; try {
        const results = await searchPlaces(this.state.query, this.state.ym);
        this.setState({ results });
        if (!results.length)
            this.note('Ничего не найдено');
    }
    catch (e) {
        this.fail(e);
    } };
    startMark = () => { if (this.requireUser())
        this.setState({ panel: 'mark', selected: null, pick: 'mark', point: null, form: emptyMark() }); };
    submitMark = async (e: any) => { e.preventDefault(); const s = this.state; if (!s.point)
        return this.note('Укажите точку на карте'); if (!this.requireUser())
        return; if (!(s.point[0] >= 55.70 && s.point[0] <= 55.77 && s.point[1] >= 37.82 && s.point[1] <= 38.00))
        return this.note('Выберите точку в рабочей зоне Новокосино'); const mark = { ...s.form, id: id(), lat: s.point[0], lon: s.point[1] }; try {
        const queue = [...read('queue', []), { owner: s.user.id, mark }];
        store('queue', queue);
        this.setState({ queue, panel: '', pick: '', point: null }, () => this.sync());
        this.note(navigator.onLine ? 'Отметка добавлена в очередь публикации' : 'Отметка сохранена. Отправим при подключении.');
    }
    catch {
        this.note('Не хватило места в браузере. Попробуйте без фото.');
    } };
    vote = async (kind: string) => { if (!this.requireUser())
        return; try {
        await api('/marks/' + this.state.selected.id + '/' + kind, 'POST');
        await this.refresh();
        this.note(kind === 'confirm' ? 'Подтверждение учтено' : 'Жалоба учтена');
    }
    catch (e) {
        this.fail(e);
    } };
    resolve = async (value: string): Promise<Point> => { const parts = value.split(',').map(x => Number(x.trim())); if (parts.length === 2 && parts.every(Number.isFinite) && Math.abs(parts[0]) <= 90 && Math.abs(parts[1]) <= 180)
        return parts as Point; const found = await searchPlaces(value, this.state.ym); if (!found.length)
        throw Error('Адрес не найден: ' + value); return found[0].point; };
    build = async (e: any) => { e.preventDefault(); const s = this.state; this.setState({ busy: true, routes: [] }); try {
        const a = s.a || await this.resolve(s.aText), b = s.b || await this.resolve(s.bText);
        const routes = await makeRoutes(a, b, s.ym);
        routes.forEach(r => r.near = nearRoute(r, this.state.marks));
        routes.sort((x, y) => s.wheelchair ? (x.near!.length - y.near!.length || x.seconds - y.seconds) : x.seconds - y.seconds);
        this.setState({ a, b, routes, routeIndex: 0, focus: routes[0].points[Math.floor(routes[0].points.length / 2)], pick: '' });
    }
    catch (e) {
        this.fail(e);
    }
    finally {
        this.setState({ busy: false });
    } };
    save = async (kind: string, data: any, key: string) => { if (!this.requireUser())
        return; try {
        await api('/saved/' + kind, 'PUT', { id: key, data });
        await this.profile();
        this.note('Сохранено');
    }
    catch (e) {
        this.fail(e);
    } };
    remove = async (kind: string, key: string) => { try {
        await api('/saved/' + kind + '/' + encodeURIComponent(key), 'DELETE');
        await this.profile();
    }
    catch (e) {
        this.fail(e);
    } };
    send = async (e: any) => { e.preventDefault(); const s = this.state, msg = s.message.trim(); if (!msg || s.chatBusy)
        return; if (!this.requireUser())
        return; this.setState({ message: '', chatBusy: true, messages: [...s.messages, { role: 'user', content: msg }] }); try {
        const r = s.routes[s.routeIndex];
        const ans = await api('/chat', 'POST', { message: msg, history: s.messages.slice(-12), needs: s.needs, route: r ? { meters: r.meters, seconds: r.seconds, near: r.near?.map((m: Mark) => ({ category: m.category, lat: m.lat, lon: m.lon })) } : null });
        this.setState((st: any) => ({ messages: [...st.messages, { role: 'assistant', content: ans.reply }] }));
    }
    catch (e) {
        this.note(e.message);
        this.setState({ message: msg, messages: s.messages });
    }
    finally {
        this.setState({ chatBusy: false });
    } };
    formSet = (key: string, val: any) => this.setState((s: any) => ({ form: { ...s.form, [key]: val } }));
    switchTab = (tab: string) => this.setState({ tab, pick: '' });
    render() { const s = this.state; const pending = s.queue.filter((x: any) => x.owner === s.user?.id).map((x: any) => ({ ...x.mark, pending: true })); const all = [...s.marks, ...pending.filter((m: Mark) => !s.marks.some((x: Mark) => x.id === m.id))]; const visible = all.filter((m: Mark) => (s.filter === 'all' || m.status === s.filter) && (s.categoryFilter === 'all' || m.category === s.categoryFilter)); const route = s.routes[s.routeIndex]; const selected = s.selected; return <div className="app"><aside className="sidebar"><div className="brand"><div className="logo">A<span>W</span>O</div><div><strong>AWO</strong><small>Район без препятствий</small></div></div><div className="nav">{nav.map(([key, icon, label]) => <button key={key} className={s.tab === key ? 'active' : ''} onClick={() => this.switchTab(key)} aria-current={s.tab === key ? 'page' : undefined}><span>{icon}</span>{label}</button>)}</div><div className="side-bottom"><span className={'online ' + (s.online ? '' : 'offline')}></span>{s.online ? 'На связи' : 'Офлайн'}<small>Новокосино · Москва</small></div></aside><main><header><div><div className="eyebrow">AWO / МОСКВА</div><h1>{s.tab === 'map' ? 'Карта доступности' : s.tab === 'ai' ? 'AWO AI' : 'Мой профиль'}</h1></div><button className="icon-btn" aria-label="Переключить тему" onClick={() => this.setting('theme', s.theme === 'light' ? 'dark' : 'light')}>{s.theme === 'light' ? '☾' : '☀'}</button></header>{!s.online && <div className="offline-banner">Нет интернета. Сохранённые данные доступны, новые отметки ждут синхронизации.</div>}{s.tab === 'map' && <div className="map-layout"><div className="map-main"><form className="search" onSubmit={this.search}><span>⌕</span><input aria-label="Поиск адреса" placeholder="Улица, адрес или организация" value={s.query} onChange={(e: any) => this.setState({ query: e.target.value })}/><button type="submit" className="secondary">Найти</button></form>{s.results.length > 0 && <div className="results">{s.results.map((r: any, i: number) => <button key={i} onClick={() => this.setState({ focus: r.point, results: [], query: r.name })}>{r.name}</button>)}<button onClick={() => this.setState({ results: [] })}>Закрыть</button></div>}<div className="filters">{[['all', 'Все'], ['red', '! Препятствия'], ['yellow', '~ Частично'], ['green', '✓ Доступно']].map(([k, l]) => <button key={k} className={'chip ' + (s.filter === k ? 'chosen' : '')} onClick={() => this.setState({ filter: k })}>{l}</button>)}</div><div className="map-wrap"><MapView ym={s.ym} onFail={() => this.setState({ ym: null })} focus={s.focus} marks={visible} point={s.point} gps={s.gps} a={s.a} b={s.b} route={route} onPick={this.pick} onMark={(m: Mark) => this.setState({ selected: m, panel: 'detail', pick: '' })}/><div className="map-label"><span className="online"></span> Новокосино <small>{s.ym ? 'Яндекс Карты' : 'OpenStreetMap'}</small></div><button className="locate" aria-label="Моё местоположение" onClick={() => this.gps()}>⌖</button>{s.pick && <div className="pick-hint">Нажмите на карту, чтобы выбрать {s.pick === 'mark' ? 'место отметки' : s.pick === 'a' ? 'начало' : 'конец'} <button onClick={() => this.setState({ pick: '' })}>×</button></div>}</div><div className="map-actions"><button className="primary" onClick={this.startMark}>＋ Добавить отметку</button><button className="secondary" onClick={() => this.setState({ panel: 'route', pick: '', selected: null })}>↗ Маршрут</button></div></div><section className="panel"><div className="panel-head"><div><div className="eyebrow">НОВОКОСИНО</div><h2>{s.panel === 'route' ? 'Навигатор' : s.panel === 'mark' ? 'Новая отметка' : s.panel === 'detail' ? 'Об объекте' : 'Обзор района'}</h2></div>{s.panel && <button className="icon-btn" aria-label="Закрыть" onClick={() => this.setState({ panel: '', selected: null, pick: '' })}>×</button>}</div>{s.panel === 'mark' ? <form className="stack" onSubmit={this.submitMark}><label>Категория<select value={s.form.category} onChange={(e: any) => this.setState((st: any) => ({ form: { ...st.form, category: e.target.value, status: categories.indexOf(e.target.value) < 8 ? 'red' : 'green' } }))}>{categories.map(c => <option key={c}>{c}</option>)}</select></label><label>Доступность<select value={s.form.status} onChange={(e: any) => this.formSet('status', e.target.value)}>{Object.entries(labels).filter(([k]) => k === 'yellow' || (categories.indexOf(s.form.category) < 8 ? k === 'red' : k === 'green')).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label><button type="button" className="secondary" onClick={() => this.setState({ pick: 'mark' })}>⌖ {s.point ? s.point.map((v: number) => v.toFixed(5)).join(', ') : 'Выбрать точку на карте'}</button><button type="button" className="secondary" onClick={() => this.gps('mark')}>Моё местоположение</button><label>Описание<textarea maxLength={600} placeholder="Что мешает или помогает пройти?" value={s.form.description} onChange={(e: any) => this.formSet('description', e.target.value)}/></label><label>Фото (необязательно)<input type="file" accept="image/*" onChange={(e: any) => { if (e.target.files[0])
        imageFile(e.target.files[0]).then(x => this.formSet('photo', x)).catch(this.fail); }}/></label>{s.form.photo && <img className="photo" src={s.form.photo} alt="Фото отметки"/>}<small>Не снимайте лица, номера машин и личные данные.</small><button className="primary">Опубликовать</button></form> : s.panel === 'route' ? <form className="stack" onSubmit={this.build}>{['a', 'b'].map((k, i) => <div key={k}><label>{i ? 'Куда' : 'Откуда'}<input required value={s[k + 'Text']} placeholder="Адрес или координаты" onChange={(e: any) => this.setState({ [k + 'Text']: e.target.value, [k]: null, routes: [] })}/></label><button type="button" className="text-btn" onClick={() => this.setState({ pick: k })}>Выбрать на карте</button>{!i && <button type="button" className="text-btn" onClick={() => this.gps('a')}>Мой GPS</button>}</div>)}<label className="check"><input type="checkbox" checked={s.wheelchair} onChange={(e: any) => this.setState({ wheelchair: e.target.checked, routes: [] })}/> Режим инвалидной коляски</label><button className="primary" disabled={s.busy}>{s.busy ? 'Строим маршрут…' : 'Построить маршрут'}</button><div className="notice">Доступность не подтверждена. Известные препятствия учитываются в пределах 35 м от линии пути. Время ориентировочное.</div>{s.routes.map((r: Route, i: number) => <button type="button" className={'route-option ' + (i === s.routeIndex ? 'chosen' : '')} key={i} onClick={() => this.setState({ routeIndex: i, focus: r.points[Math.floor(r.points.length / 2)] })}><strong>{distance(r.meters)} · {Math.ceil(r.seconds / 60)} мин</strong><small>{i === 0 ? 'Приоритетный · ' : ''}{r.near?.length || 0} известных препятствий рядом</small></button>)}{route && <div className="stack">{route.near?.map((m: Mark) => <button key={m.id} type="button" className="mark-row" onClick={() => this.setState({ focus: [m.lat, m.lon], selected: m, panel: 'detail' })}>{m.category}</button>)}<button type="button" className="secondary" onClick={() => this.save('route', { title: s.aText + ' → ' + s.bText, a: s.a, b: s.b, aText: s.aText, bText: s.bText }, id())}>Сохранить маршрут</button></div>}</form> : s.panel === 'detail' && selected ? <div className="stack"><span className={'status ' + selected.status}>{symbols[selected.status]} {labels[selected.status]}</span><h3>{selected.category}</h3><p>{selected.description || 'Описание не добавлено'}</p>{selected.photo && <img className="photo" src={selected.photo} alt="Фото объекта"/>}<small>{selected.pending ? 'Ожидает синхронизации' : `Подтверждений: ${selected.confirmations || 0} · Жалоб: ${selected.reports || 0}`}</small><small>Пользовательская информация, не официальная проверка.</small>{!selected.pending && <><button className="secondary" onClick={() => this.vote('confirm')}>✓ Подтвердить актуальность</button><button className="secondary" onClick={() => this.vote('report')}>! Пожаловаться</button><button className="secondary" onClick={() => this.save('place', { title: selected.category, point: [selected.lat, selected.lon] }, selected.id)}>♡ В избранное</button></>}<button className="primary" onClick={() => this.setState({ panel: 'route', b: [selected.lat, selected.lon], bText: selected.category, routes: [] })}>Маршрут сюда</button></div> : <><p className="muted">Город, доступный каждому. Найдите удобный путь или помогите другим, добавив отметку.</p><div className="stats">{[['red', 'Препятствия'], ['yellow', 'Частично'], ['green', 'Доступно']].map(([k, v]) => <div key={k}><span className={'status ' + k}>{symbols[k]}</span><strong>{all.filter((m: Mark) => m.status === k).length}</strong><small>{v}</small></div>)}</div><label>Категория<select value={s.categoryFilter} onChange={(e: any) => this.setState({ categoryFilter: e.target.value })}><option value="all">Все категории</option>{categories.map(c => <option key={c}>{c}</option>)}</select></label><h3>Отметки района</h3>{visible.length ? visible.map((m: Mark) => <button key={m.id} className="mark-row" onClick={() => this.setState({ selected: m, panel: 'detail', focus: [m.lat, m.lon] })}><span className={'status ' + m.status}>{symbols[m.status]}</span><span>{m.category}<small>{m.pending ? 'Ожидает отправки' : m.description || 'Пользовательская отметка'}</small></span>›</button>) : <div className="empty"><span>⌖</span><strong>Пока нет отметок</strong><small>Здесь появятся реальные сообщения пользователей.</small></div>}</>}</section></div>}{s.tab === 'ai' && <section className="chat page-card"><div className="chat-top"><div className="ai-logo">✧</div><div><h2>AWO AI</h2><small>{s.config?.ai ? 'Помощник по доступности' : 'Модель ещё не подключена'}</small></div></div><div className="messages">{!s.messages.length && <div className="welcome"><h2>Чем помочь?</h2><p>Спросите о доступности района, отметках или построенном маршруте.</p>{['Какие препятствия известны в районе?', 'Как добавить отметку?', 'Помоги оценить мой маршрут'].map(q => <button className="secondary" key={q} onClick={() => this.setState({ message: q })}>{q}</button>)}</div>}{s.messages.map((m: any, i: number) => <div key={i} className={'bubble ' + m.role}>{m.content}</div>)}{s.chatBusy && <div className="bubble assistant">Обрабатываем запрос…</div>}</div><form className="chat-form" onSubmit={this.send}><input maxLength={2000} placeholder="Напишите сообщение…" aria-label="Сообщение" value={s.message} onChange={(e: any) => this.setState({ message: e.target.value })}/><button className="primary" disabled={s.chatBusy || !s.message.trim()}>↑</button></form><small>ИИ может ошибаться. Не передавайте личные данные.</small></section>}{s.tab === 'profile' && <div className="profile-grid"><section className="page-card stack">{s.user ? <><div className="profile-intro">{s.avatar ? <img src={s.avatar} alt="Аватар"/> : <span className="avatar">{s.user.name[0].toUpperCase()}</span>}<div><h2>{s.user.name}</h2><small>Участник AWO</small></div></div><label>Имя<input value={s.profileName} maxLength={60} onChange={(e: any) => this.setState({ profileName: e.target.value })}/></label><label>Аватар<input type="file" accept="image/*" onChange={(e: any) => { if (e.target.files[0])
        imageFile(e.target.files[0]).then(x => this.setState({ avatar: x })).catch(this.fail); }}/></label><button className="primary" onClick={async () => { try {
        await api('/profile', 'PUT', { name: s.profileName, avatar: s.avatar });
        await this.profile();
        this.note('Профиль обновлён');
    }
    catch (e) {
        this.fail(e);
    } }}>Сохранить профиль</button><button className="secondary" onClick={this.logout}>Выйти</button></> : <form className="stack" onSubmit={this.auth}><h2>{s.authMode === 'login' ? 'Вход в AWO' : 'Регистрация'}</h2>{s.authMode === 'register' && <label>Имя<input required maxLength={60} value={s.name} onChange={(e: any) => this.setState({ name: e.target.value })}/></label>}<label>Почта<input type="email" required value={s.email} onChange={(e: any) => this.setState({ email: e.target.value })}/></label><label>Пароль<input type="password" required minLength={8} value={s.password} onChange={(e: any) => this.setState({ password: e.target.value })}/></label><button className="primary">{s.authMode === 'login' ? 'Войти' : 'Создать аккаунт'}</button><button type="button" className="text-btn" onClick={() => this.setState({ authMode: s.authMode === 'login' ? 'register' : 'login' })}>{s.authMode === 'login' ? 'Создать аккаунт' : 'Уже есть аккаунт'}</button></form>}</section><section className="page-card stack"><h2>Настройки</h2><label>Тема<select value={s.theme} onChange={(e: any) => this.setting('theme', e.target.value)}><option value="light">Светлая</option><option value="dark">Тёмная</option></select></label><label>Размер текста<select value={s.font} onChange={(e: any) => this.setting('font', e.target.value)}><option value="normal">Обычный</option><option value="large">Крупный</option></select></label><label>Предпочтения для ИИ<textarea maxLength={300} placeholder="Например: избегать лестниц. Без личных данных." value={s.needs} onChange={(e: any) => this.setting('needs', e.target.value)}/></label><button className="secondary" onClick={async () => { if (s.install) {
        await s.install.prompt();
        this.setState({ install: null });
    }
    else
        this.note('iPhone: Safari → Поделиться → На экран «Домой». На других устройствах — меню браузера → Установить.'); }}>Установить приложение</button><small>Офлайн: {pending.length} отметок в очереди.</small><button className="secondary" onClick={() => { this.sync(); this.refresh(); }}>Синхронизировать</button></section>{s.user && <section className="page-card stack wide"><h2>Мои отметки</h2>{all.filter((m: Mark) => m.user_id === s.user.id || m.pending).map((m: Mark) => <button key={m.id} className="mark-row" onClick={() => this.setState({ tab: 'map', panel: 'detail', selected: m, focus: [m.lat, m.lon] })}>{m.category} {m.pending ? '· в очереди' : ''}</button>)}{!all.some((m: Mark) => m.user_id === s.user.id || m.pending) && <p className="muted">Пока пусто.</p>}<h2>Избранное и маршруты</h2>{s.user.saved.map((x: any) => <div key={x.kind + x.id} className="saved-row"><button className="mark-row" onClick={() => x.kind === 'place' ? this.setState({ tab: 'map', focus: x.data.point, panel: '' }) : this.setState({ tab: 'map', panel: 'route', a: x.data.a, b: x.data.b, aText: x.data.aText, bText: x.data.bText, routes: [] })}>{x.data.title}</button><button className="icon-btn" aria-label="Удалить" onClick={() => this.remove(x.kind, x.id)}>×</button></div>)}{!s.user.saved.length && <p className="muted">Пока ничего не сохранено.</p>}</section>}</div>}</main>{s.toast && <div className="toast" role="status">{s.toast}<button onClick={() => this.setState({ toast: '' })} aria-label="Закрыть уведомление">×</button></div>}</div>; }
}
ReactDOM.render(<App />, document.getElementById('root'));
if ('serviceWorker' in navigator)
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => { }));
