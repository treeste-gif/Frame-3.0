import { useEffect, useMemo, useState } from 'react'
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, CalendarDays,
  Check, ChevronDown, CircleHelp, Clapperboard, Clock3, Command, FileText,
  FolderKanban, LayoutDashboard, LogOut, Menu, MoreHorizontal, Plus, Search,
  Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Users, Video, Wallet,
  X, BriefcaseBusiness, Camera, Image, Send, Trash2, CheckCircle2
} from 'lucide-react'
import { isSupabaseConfigured, supabase } from './supabase'

const demoKey = 'frame-3-demo-state'
const initialDemo = {
  workspace: { id: 'demo', name: 'Meu estúdio', role: 'owner' },
  clients: [
    { id: 'c1', name: 'Casa Aurora', contact: 'Marina Costa', email: 'marina@exemplo.com' },
    { id: 'c2', name: 'Norte Criativo', contact: 'Lucas Reis', email: 'lucas@exemplo.com' },
    { id: 'c3', name: 'Estúdio Vértice', contact: 'Ana Lima', email: 'ana@exemplo.com' }
  ],
  demands: [
    { id: 'd1', title: 'Filme institucional', client_name: 'Casa Aurora', service_type: 'Vídeo', status: 'briefing', deadline: '2026-12-18', created_at: '2026-12-08' },
    { id: 'd2', title: 'Cobertura de evento', client_name: 'Norte Criativo', service_type: 'Captação', status: 'received', deadline: '2026-12-21', created_at: '2026-12-07' },
    { id: 'd3', title: 'Pacote de reels', client_name: 'Estúdio Vértice', service_type: 'Edição', status: 'proposal', deadline: '2026-12-14', created_at: '2026-12-05' }
  ],
  projects: [
    { id: 'p1', name: 'Campanha de verão', client_name: 'Casa Aurora', status: 'in_progress', deadline: '2026-12-16' },
    { id: 'p2', name: 'Manifesto da marca', client_name: 'Norte Criativo', status: 'in_progress', deadline: '2026-12-22' }
  ],
  tasks: [
    { id: 't1', title: 'Selecionar trilha', done: false },
    { id: 't2', title: 'Enviar primeira montagem', done: true },
    { id: 't3', title: 'Revisar roteiro', done: false }
  ]
}

function loadDemo() {
  try { return JSON.parse(localStorage.getItem(demoKey)) || initialDemo }
  catch { return initialDemo }
}
function saveDemo(data) { localStorage.setItem(demoKey, JSON.stringify(data)) }
function dateLabel(value) {
  if (!value) return 'Sem prazo'
  return new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}
function statusLabel(status) {
  return ({ received: 'Recebida', briefing: 'Briefing', assessment: 'Em análise', proposal: 'Proposta', approved: 'Aprovada', in_progress: 'Em produção', done: 'Concluído' })[status] || status
}
function initials(name='') { return name.split(' ').slice(0,2).map(s => s[0]).join('').toUpperCase() }
function todayLabel() {
  return new Date()
    .toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
    .replace(', ', ' · ')
    .toUpperCase()
}

export default function App() {
  const [demo, setDemo] = useState(loadDemo)
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [workspace, setWorkspace] = useState(demo.workspace)
  const [clients, setClients] = useState(demo.clients)
  const [demands, setDemands] = useState(demo.demands)
  const [projects, setProjects] = useState(demo.projects)
  const [tasks, setTasks] = useState(demo.tasks)
  const [page, setPage] = useState('overview')
  const [authMode, setAuthMode] = useState('login')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authName, setAuthName] = useState('')
  const [authError, setAuthError] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [showDemand, setShowDemand] = useState(false)
  const [showClient, setShowClient] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(isSupabaseConfigured)

  const isDemo = !isSupabaseConfigured || !session
  const canSeeFinance = workspace?.role === 'owner'

  useEffect(() => {
    if (!isSupabaseConfigured) { setLoading(false); return }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (data.session) loadCloud(data.session)
      else setLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      if (nextSession) loadCloud(nextSession)
      else {
        setProfile(null); setWorkspace(null); setLoading(false)
      }
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) saveDemo({ workspace, clients, demands, projects, tasks })
  }, [workspace, clients, demands, projects, tasks])

  async function loadCloud(currentSession) {
    setLoading(true)
    const user = currentSession.user
    setProfile({ id: user.id, email: user.email, name: user.user_metadata?.full_name || user.email })
    const { data: membership, error: memberError } = await supabase
      .from('workspace_members')
      .select('role, workspaces(id,name)')
      .eq('user_id', user.id).limit(1).maybeSingle()
    if (memberError || !membership) {
      setNotice('Sua conta foi criada, mas ainda não encontramos um workspace. Confira se executou o SQL de instalação.')
      setLoading(false); return
    }
    const activeWorkspace = { ...membership.workspaces, role: membership.role }
    setWorkspace(activeWorkspace)
    const [clientRes, demandRes, projectRes, taskRes] = await Promise.all([
      supabase.from('clients').select('*').eq('workspace_id', activeWorkspace.id).order('created_at', { ascending: false }),
      supabase.from('demands').select('*, clients(name)').eq('workspace_id', activeWorkspace.id).order('created_at', { ascending: false }),
      supabase.from('projects').select('*, clients(name)').eq('workspace_id', activeWorkspace.id).order('created_at', { ascending: false }),
      supabase.from('tasks').select('*').eq('workspace_id', activeWorkspace.id).order('created_at', { ascending: false })
    ])
    if (clientRes.error) setNotice(clientRes.error.message)
    setClients(clientRes.data || [])
    setDemands((demandRes.data || []).map(d => ({ ...d, client_name: d.clients?.name || 'Sem cliente' })))
    setProjects((projectRes.data || []).map(p => ({ ...p, client_name: p.clients?.name || 'Sem cliente' })))
    setTasks(taskRes.data || [])
    setLoading(false)
  }

  async function authenticate(e) {
    e.preventDefault(); setAuthError(''); setAuthBusy(true)
    const result = authMode === 'signup'
      ? await supabase.auth.signUp({ email: authEmail, password: authPassword, options: { data: { full_name: authName } } })
      : await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword })
    if (result.error) setAuthError(result.error.message)
    else if (authMode === 'signup' && !result.data.session) setAuthError('Confira seu e-mail para confirmar o cadastro. Depois, entre no FRAME.')
    setAuthBusy(false)
  }

  async function signOut() {
    if (isSupabaseConfigured && session) await supabase.auth.signOut()
    setSession(null); setProfile(null)
  }

  async function createDemand(form) {
    if (isDemo) {
      const item = { ...form, id: crypto.randomUUID(), created_at: new Date().toISOString() }
      setDemands(prev => [item, ...prev])
    } else {
      const client = clients.find(c => c.id === form.client_id)
      const { data, error } = await supabase.from('demands').insert({
        workspace_id: workspace.id, title: form.title, client_id: form.client_id || null,
        service_type: form.service_type, deadline: form.deadline || null,
        description: form.description, status: 'received'
      }).select('*, clients(name)').single()
      if (error) { setNotice(error.message); return }
      setDemands(prev => [{ ...data, client_name: client?.name || 'Sem cliente' }, ...prev])
    }
    setShowDemand(false); setNotice('Demanda registrada.')
  }

  async function createClient(form) {
    if (isDemo) setClients(prev => [{ ...form, id: crypto.randomUUID() }, ...prev])
    else {
      const { data, error } = await supabase.from('clients').insert({ ...form, workspace_id: workspace.id }).select().single()
      if (error) { setNotice(error.message); return }
      setClients(prev => [data, ...prev])
    }
    setShowClient(false); setNotice('Cliente cadastrado.')
  }

  async function toggleTask(task) {
    const next = !task.done
    if (isDemo) setTasks(prev => prev.map(t => t.id === task.id ? { ...t, done: next } : t))
    else {
      const { error } = await supabase.from('tasks').update({ done: next }).eq('id', task.id)
      if (error) { setNotice(error.message); return }
      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, done: next } : t))
    }
  }

  const filteredDemands = useMemo(() => demands.filter(d => `${d.title} ${d.client_name || ''} ${d.service_type || ''}`.toLowerCase().includes(query.toLowerCase())), [demands, query])
  const nav = [
    { id: 'overview', label: 'Visão geral', icon: LayoutDashboard },
    { id: 'demands', label: 'Demandas', icon: Clapperboard, count: demands.length },
    { id: 'projects', label: 'Projetos', icon: FolderKanban },
    { id: 'calendar', label: 'Calendário', icon: CalendarDays },
    { id: 'clients', label: 'Clientes', icon: Users },
    { id: 'pricing', label: 'Precificação', icon: SlidersHorizontal },
    { id: 'proposals', label: 'Propostas', icon: FileText },
  ]

  if (isSupabaseConfigured && !session) return <AuthScreen mode={authMode} setMode={setAuthMode} email={authEmail} setEmail={setAuthEmail} password={authPassword} setPassword={setAuthPassword} name={authName} setName={setAuthName} error={authError} busy={authBusy} onSubmit={authenticate} />
  if (loading) return <div className="loading-screen"><div className="brand-mark">F.</div><p>Preparando seu espaço de trabalho…</p></div>

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
        <div className="brand"><div className="brand-mark">F.</div><div><strong>FRAME</strong><small>GESTÃO AUDIOVISUAL</small></div><button className="icon-button mobile-close" onClick={() => setMobileNav(false)}><X size={18}/></button></div>
        <button className="workspace-switch"><span className="workspace-avatar">{initials(workspace?.name || 'Meu espaço')}</span><span className="workspace-copy"><b>{workspace?.name || 'Meu espaço'}</b><small>{workspace?.role === 'owner' ? 'Workspace pessoal · Owner' : `Workspace · ${workspace?.role || 'membro'}`}</small></span><ChevronDown size={15}/></button>
        <div className="nav-caption">WORKSPACE</div>
        <nav>{nav.map(item => <button key={item.id} className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => { setPage(item.id); setMobileNav(false) }}><item.icon size={17}/><span>{item.label}</span>{item.count ? <em>{item.count}</em> : null}</button>)}</nav>
        <div className="nav-caption management-caption">GESTÃO</div>
        <nav>
          {canSeeFinance && <button className={`nav-item ${page === 'finance' ? 'active' : ''}`} onClick={() => { setPage('finance'); setMobileNav(false) }}><Wallet size={17}/><span>Financeiro</span><span className="lock-label">OWNER</span></button>}
          <button className={`nav-item ${page === 'team' ? 'active' : ''}`} onClick={() => { setPage('team'); setMobileNav(false) }}><Users size={17}/><span>Equipe</span></button>
          <button className={`nav-item ${page === 'settings' ? 'active' : ''}`} onClick={() => { setPage('settings'); setMobileNav(false) }}><Settings2 size={17}/><span>Configurações</span></button>
        </nav>
        <div className="sidebar-bottom"><div className="help-card"><CircleHelp size={17}/><div><b>Precisa de ajuda?</b><small>Consulte o guia do FRAME</small></div><ArrowUpRight size={14}/></div><div className="user-row"><div className="user-avatar">{initials(profile?.name || 'AR')}</div><div className="user-info"><b>{profile?.name || 'Modo demonstração'}</b><small>{profile?.email || 'Prévia local'}</small></div><button className="icon-button" onClick={signOut} title="Sair"><LogOut size={16}/></button></div></div>
      </aside>
      {mobileNav && <div className="mobile-backdrop" onClick={() => setMobileNav(false)} />}
      <main className="main-area">
        <header className="topbar"><div className="topbar-left"><button className="icon-button menu-button" onClick={() => setMobileNav(true)}><Menu size={20}/></button><span className="breadcrumb">Workspace <span>/</span> {nav.find(n => n.id === page)?.label || ({ finance: 'Financeiro', team: 'Equipe', settings: 'Configurações' }[page] || 'FRAME')}</span></div><div className="topbar-actions"><div className="search-box"><Search size={15}/><input placeholder="Buscar no FRAME" value={query} onChange={e => setQuery(e.target.value)}/><kbd>⌘ K</kbd></div><button className="icon-button notification"><Bell size={18}/><i/></button><div className="top-avatar">{initials(profile?.name || 'AR')}</div></div></header>
        {!isSupabaseConfigured && <div className="demo-banner"><Sparkles size={15}/><span><b>Modo demonstração</b> — alterações ficam salvas somente neste navegador. Conecte o Supabase para habilitar contas e dados compartilhados.</span></div>}
        {notice && <div className="notice"><span>{notice}</span><button onClick={() => setNotice('')}><X size={15}/></button></div>}
        <div className="page-content">
          {page === 'overview' && <Overview workspace={workspace} demands={demands} projects={projects} tasks={tasks} clients={clients} canSeeFinance={canSeeFinance} onNewDemand={() => setShowDemand(true)} onNavigate={setPage} />}
          {page === 'demands' && <Demands demands={filteredDemands} onNew={() => setShowDemand(true)} />}
          {page === 'projects' && <Projects projects={projects} tasks={tasks} onToggle={toggleTask}/>}
          {page === 'clients' && <Clients clients={clients} onNew={() => setShowClient(true)}/>}
          {page === 'calendar' && <SimplePage icon={CalendarDays} eyebrow="PLANEJAMENTO" title="Calendário" description="Organize captações, entregas, reuniões e prazos em um só lugar." tag="Em construção"/>}
          {page === 'pricing' && <SimplePage icon={SlidersHorizontal} eyebrow="COMERCIAL" title="Precificação" description="Estruture custos, horas de trabalho, equipamentos, impostos e margem para formar seus preços." tag="Próxima etapa"/>}
          {page === 'proposals' && <SimplePage icon={FileText} eyebrow="COMERCIAL" title="Propostas" description="Transforme o escopo aprovado em uma proposta comercial clara, com entregáveis e condições." tag="Próxima etapa"/>}
          {page === 'finance' && canSeeFinance && <SimplePage icon={Wallet} eyebrow="PRIVADO · OWNER" title="Financeiro" description="O módulo financeiro será conectado às receitas, despesas, pagamentos e relatórios privados do proprietário." tag="Acesso restrito"/>}
          {page === 'team' && <SimplePage icon={Users} eyebrow="COLABORAÇÃO" title="Equipe" description="Convites diretos, solicitações de entrada, funções e permissões por workspace." tag="Próxima etapa"/>}
          {page === 'settings' && <SimplePage icon={Settings2} eyebrow="WORKSPACE" title="Configurações" description="Gerencie identidade do workspace, preferências e configurações da conta." tag="Próxima etapa"/>}
        </div>
        <footer className="footer"><span>FRAME® 3.0</span><span>Feito para quem produz.</span><span>Prévia de produto · 2026</span></footer>
      </main>
      {showDemand && <DemandModal clients={clients} onClose={() => setShowDemand(false)} onSave={createDemand}/>}
      {showClient && <ClientModal onClose={() => setShowClient(false)} onSave={createClient}/>}
    </div>
  )
}

function AuthScreen({ mode, setMode, email, setEmail, password, setPassword, name, setName, error, busy, onSubmit }) {
  return <div className="auth-layout"><div className="auth-art"><div className="auth-brand"><div className="brand-mark">F.</div><span>FRAME</span></div><div className="auth-art-copy"><span>GESTÃO PARA QUEM CRIA</span><h1>Seu trabalho<br/>em movimento.</h1><p>Da primeira demanda à entrega final, organize a operação audiovisual em um só lugar.</p></div><div className="auth-art-foot">FRAME® — 3.0</div></div><div className="auth-panel"><div className="auth-form-wrap"><div className="auth-mobile-brand"><div className="brand-mark">F.</div> FRAME</div><span className="eyebrow">{mode === 'login' ? 'BEM-VINDO DE VOLTA' : 'COMECE SEU WORKSPACE'}</span><h2>{mode === 'login' ? 'Acesse seu espaço.' : 'Crie sua conta.'}</h2><p className="muted">{mode === 'login' ? 'Entre para continuar seu trabalho.' : 'Seu espaço pessoal será criado automaticamente.'}</p><form onSubmit={onSubmit} className="auth-form">{mode === 'signup' && <label>Nome<input required value={name} onChange={e => setName(e.target.value)} placeholder="Seu nome"/></label>}<label>E-mail<input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="voce@email.com"/></label><label>Senha<input required minLength="8" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Mínimo de 8 caracteres"/></label>{error && <div className="form-error">{error}</div>}<button className="primary-button full" disabled={busy}>{busy ? 'Aguarde…' : mode === 'login' ? 'Entrar no FRAME' : 'Criar conta'}<ArrowRight size={16}/></button></form><p className="auth-switch">{mode === 'login' ? 'Ainda não tem uma conta?' : 'Já possui uma conta?'} <button onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>{mode === 'login' ? 'Criar conta' : 'Fazer login'}</button></p><div className="auth-legal">Ao continuar, você concorda com os termos de uso e a política de privacidade do FRAME.</div></div></div></div>
}

function Overview({ workspace, demands, projects, tasks, clients, canSeeFinance, onNewDemand, onNavigate }) {
  const active = projects.filter(p => p.status !== 'done').length
  const open = demands.filter(d => !['approved','done'].includes(d.status)).length
  const completed = tasks.filter(t => t.done).length
  return <><div className="page-heading"><div><div className="eyebrow">{todayLabel()}</div><h1>Visão geral<span className="period-dot">.</span></h1><p>Uma visão clara do que está acontecendo no seu workspace.</p></div><button className="primary-button" onClick={onNewDemand}><Plus size={16}/> Nova demanda</button></div><div className="welcome-strip"><div className="welcome-icon"><Clapperboard size={21}/></div><div><b>{workspace?.name || 'Seu workspace'} está em movimento.</b><span>Organize o fluxo de trabalho, acompanhe prazos e mantenha cada entrega no lugar.</span></div><button onClick={() => onNavigate('demands')}>Ver demandas <ArrowRight size={15}/></button></div><div className="stats-grid"><Stat label="Demandas em aberto" value={open} note="Solicitações em andamento" icon={Clapperboard} tone="coral"/><Stat label="Projetos ativos" value={active} note="Em produção agora" icon={Video} tone="blue"/><Stat label="Clientes" value={clients.length} note="Relacionamentos cadastrados" icon={Users} tone="pink"/><Stat label="Tarefas concluídas" value={`${completed}/${tasks.length}`} note="Acompanhamento da equipe" icon={CheckCircle2} tone="navy"/></div><div className="marquee" aria-hidden="true"><div className="marquee-track">{[0,1].map(k => ['Demandas','Projetos','Clientes','Prazos','Entregas','Propostas'].map(t => <span key={k+t}>{t}<i>✺</i></span>))}</div></div><div className="content-grid"><section className="panel demands-panel"><div className="panel-heading"><div><span className="eyebrow">FLUXO DE TRABALHO</span><h2>Demandas recentes</h2></div><button className="text-button" onClick={() => onNavigate('demands')}>Ver todas <ArrowRight size={14}/></button></div>{demands.slice(0,4).map(d => <div className="demand-row" key={d.id}><div className="demand-symbol"><Video size={17}/></div><div className="demand-main"><b>{d.title}</b><span>{d.client_name || 'Sem cliente'} · {d.service_type || 'Serviço'}</span></div><div className="demand-meta"><Status status={d.status}/><small>{dateLabel(d.deadline)}</small></div></div>)}{!demands.length && <Empty text="Nenhuma demanda cadastrada ainda."/>}</section><section className="panel projects-panel"><div className="panel-heading"><div><span className="eyebrow">PRODUÇÃO</span><h2>Projetos ativos</h2></div><button className="more-button"><MoreHorizontal size={18}/></button></div>{projects.slice(0,3).map((p,i) => <div className="project-card" key={p.id}><div className="project-card-top"><div className={`project-thumb thumb-${i+1}`}><Camera size={19}/></div><div><b>{p.name}</b><span>{p.client_name || 'Cliente'}</span></div><span className="project-date">{dateLabel(p.deadline)}</span></div><div className="progress-line"><span style={{width: `${[68,42,85][i%3]}%`}}/></div><small className="progress-label">Produção em andamento</small></div>)}{!projects.length && <Empty text="Nenhum projeto ativo."/>}</section></div><div className="bottom-grid"><section className="panel task-panel"><div className="panel-heading"><div><span className="eyebrow">ROTINA</span><h2>Checklist de produção</h2></div><span className="soft-count">{completed}/{tasks.length}</span></div>{tasks.slice(0,4).map(t => <div className="task-row" key={t.id}><span className={`task-check ${t.done ? 'checked' : ''}`}>{t.done && <Check size={12}/>}</span><span className={t.done ? 'task-done' : ''}>{t.title}</span></div>)}</section><section className="quote-panel"><span className="eyebrow">FRAME / PRINCÍPIO 01</span><div className="quote-mark">“</div><h2>Menos ruído.<br/>Mais produção.</h2><p>Uma boa operação deixa espaço para o trabalho criativo acontecer.</p><div className="quote-line"/></section></div></>
}
function Stat({ label, value, note, icon: Icon, tone }) { return <div className="stat-card"><div className={`stat-icon ${tone}`}><Icon size={18}/></div><span className="stat-label">{label}</span><strong>{value}</strong><small>{note}</small></div> }
function Status({ status }) { return <span className={`status status-${status}`}>{statusLabel(status)}</span> }
function Empty({ text }) { return <div className="empty-state">{text}</div> }

function Demands({ demands, onNew }) {
  return <><div className="page-heading"><div><div className="eyebrow">OPERAÇÃO / ENTRADA</div><h1>Demandas<span className="period-dot">.</span></h1><p>O ponto de partida de cada trabalho.</p></div><button className="primary-button" onClick={onNew}><Plus size={16}/> Nova demanda</button></div><div className="toolbar"><div className="filter-label"><SlidersHorizontal size={15}/> Todas as demandas <ChevronDown size={14}/></div><span className="result-count">{demands.length} registros</span></div><div className="table-panel"><div className="table-head"><span>DEMANDA</span><span>CLIENTE</span><span>TIPO</span><span>STATUS</span><span>PRAZO</span></div>{demands.map(d => <div className="table-row" key={d.id}><div className="table-title"><div className="table-icon"><Video size={16}/></div><b>{d.title}</b></div><span>{d.client_name || '—'}</span><span>{d.service_type || '—'}</span><Status status={d.status}/><span className="table-date">{dateLabel(d.deadline)}</span></div>)}{!demands.length && <Empty text="Nenhuma demanda encontrada. Crie a primeira para começar."/>}</div></>
}
function Projects({ projects, tasks, onToggle }) {
  return <><div className="page-heading"><div><div className="eyebrow">OPERAÇÃO / EXECUÇÃO</div><h1>Projetos<span className="period-dot">.</span></h1><p>Acompanhe o que está em produção e o que precisa avançar.</p></div></div><div className="projects-list">{projects.map((p,i) => <div className="project-full-card" key={p.id}><div className={`project-thumb large thumb-${i+1}`}><Video size={22}/></div><div className="project-full-main"><div className="project-full-top"><div><span className="eyebrow">PROJETO · {String(i+1).padStart(2,'0')}</span><h2>{p.name}</h2><p>{p.client_name || 'Cliente não informado'} · Entrega {dateLabel(p.deadline)}</p></div><Status status={p.status}/></div><div className="project-tasks">{tasks.slice(i, i+2).map(t => <button className="mini-task" key={t.id} onClick={() => onToggle(t)}><span className={`task-check ${t.done ? 'checked' : ''}`}>{t.done && <Check size={12}/>}</span>{t.title}</button>)}</div></div></div>)}{!projects.length && <Empty text="Os projetos convertidos a partir das demandas aparecerão aqui."/>}</div></>
}
function Clients({ clients, onNew }) {
  return <><div className="page-heading"><div><div className="eyebrow">RELACIONAMENTO / CRM</div><h1>Clientes<span className="period-dot">.</span></h1><p>Histórico e informações de quem confia no seu trabalho.</p></div><button className="primary-button" onClick={onNew}><Plus size={16}/> Novo cliente</button></div><div className="client-grid">{clients.map(c => <div className="client-card" key={c.id}><div className="client-avatar">{initials(c.name)}</div><div><h3>{c.name}</h3><p>{c.contact || 'Contato não informado'}</p><small>{c.email || 'Sem e-mail'}</small></div><button className="more-button"><MoreHorizontal size={18}/></button></div>)}{!clients.length && <Empty text="Cadastre seu primeiro cliente."/>}</div></>
}
function SimplePage({ icon: Icon, eyebrow, title, description, tag }) {
  return <div className="placeholder-page"><div className="placeholder-icon"><Icon size={25}/></div><span className="eyebrow">{eyebrow}</span><h1>{title}<span className="period-dot">.</span></h1><p>{description}</p><span className="coming-tag"><Sparkles size={13}/>{tag}</span><div className="placeholder-note">Esta área faz parte do escopo do FRAME 3.0. A interface está preparada para a próxima etapa de implementação.</div></div>
}

function DemandModal({ clients, onClose, onSave }) {
  const [form, setForm] = useState({ title:'', client_id:'', client_name:'', service_type:'Vídeo', deadline:'', description:'' })
  const change = e => setForm({ ...form, [e.target.name]: e.target.value })
  return <Modal title="Nova demanda" subtitle="Registre uma nova solicitação de trabalho." onClose={onClose}><form onSubmit={e => { e.preventDefault(); onSave({ ...form, client_name: clients.find(c => c.id === form.client_id)?.name || form.client_name, status:'received' }) }}><label>Nome da demanda<input name="title" required value={form.title} onChange={change} placeholder="Ex.: Filme institucional"/></label><div className="form-two"><label>Cliente<select name="client_id" value={form.client_id} onChange={change}><option value="">Selecionar cliente</option>{clients.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label>Tipo de serviço<select name="service_type" value={form.service_type} onChange={change}>{['Vídeo','Captação','Edição','Fotografia','Motion design','Outro'].map(x => <option key={x}>{x}</option>)}</select></label></div><label>Prazo desejado<input type="date" name="deadline" value={form.deadline} onChange={change}/></label><label>Descrição / briefing<textarea name="description" rows="3" value={form.description} onChange={change} placeholder="Descreva o que o cliente precisa…"/></label><div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancelar</button><button className="primary-button"><Plus size={15}/> Registrar demanda</button></div></form></Modal>
}
function ClientModal({ onClose, onSave }) {
  const [form, setForm] = useState({ name:'', contact:'', email:'' })
  const change = e => setForm({ ...form, [e.target.name]: e.target.value })
  return <Modal title="Novo cliente" subtitle="Adicione um contato ao seu CRM." onClose={onClose}><form onSubmit={e => { e.preventDefault(); onSave(form) }}><label>Nome / empresa<input required name="name" value={form.name} onChange={change} placeholder="Nome do cliente"/></label><label>Pessoa de contato<input name="contact" value={form.contact} onChange={change} placeholder="Nome do contato"/></label><label>E-mail<input type="email" name="email" value={form.email} onChange={change} placeholder="contato@empresa.com"/></label><div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancelar</button><button className="primary-button"><Plus size={15}/> Salvar cliente</button></div></form></Modal>
}
function Modal({ title, subtitle, onClose, children }) {
  return <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}><div className="modal"><div className="modal-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><button className="icon-button" onClick={onClose}><X size={18}/></button></div>{children}</div></div>
}
