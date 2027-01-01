import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  CircleHelp,
  Clock3,
  Heart,
  Image,
  LogOut,
  LockKeyhole,
  MessageCircle,
  Mic,
  MoreHorizontal,
  Phone,
  Plus,
  Send,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import { readDemoData, saveDemoData } from "./lib/demo-data.js";
import { isSupabaseConfigured, supabase } from "./lib/supabase.js";

const NAV_ITEMS = [
  { id: "home", label: "Our space", icon: Heart },
  { id: "chat", label: "Messages", icon: MessageCircle },
  { id: "together", label: "Together", icon: Sparkles },
  { id: "memories", label: "Memories", icon: Image },
];

const ACTIVITY_IDEAS = [
  { title: "Ask each other 3 questions you have never asked before", category: "Talk" },
  { title: "Make a playlist for your next road trip", category: "Create" },
  { title: "Plan a date using only places neither of you has been", category: "Date" },
  { title: "Share one thing you admire about each other", category: "Connect" },
];

const formatTime = (value) =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(
    new Date(value),
  );
const formatDate = (value) =>
  new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(
    new Date(`${value}T12:00:00`),
  );
const errorMessage = (error) => error?.message || "Something went wrong. Please try again.";

function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [user, setUser] = useState(null);
  const [space, setSpace] = useState(null);
  const [members, setMembers] = useState([]);
  const [data, setData] = useState(() => readDemoData());
  const [page, setPage] = useState("home");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [incomingCall, setIncomingCall] = useState(null);
  const [activeCall, setActiveCall] = useState(null);
  const [createdInviteCode, setCreatedInviteCode] = useState("");
  const [authMode, setAuthMode] = useState("signin");

  const displayName = user?.user_metadata?.display_name || "Fanti";
  const partner = members.find((member) => member.user_id !== user?.id);
  const partnerName = partner?.display_name || (isSupabaseConfigured ? "Your person" : "Vick Jay");

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data: result, error: sessionError }) => {
        if (!active) return;
        if (sessionError) setError(errorMessage(sessionError));
        setSession(result?.session || null);
        setUser(result?.session?.user || null);
        setAuthLoading(false);
      })
      .catch((sessionError) => {
        if (active) {
          setError(errorMessage(sessionError));
          setAuthLoading(false);
        }
      });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user || null);
      setSpace(null);
      setMembers([]);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const loadSpace = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setError("");
    const { data: membershipRows, error: membershipError } = await supabase
      .from("space_members")
      .select("space_id, display_name, spaces(id, name, created_at)")
      .eq("user_id", user.id);
    if (membershipError) {
      setError(errorMessage(membershipError));
      setLoading(false);
      return;
    }
    const membership = membershipRows?.[0];
    if (!membership?.spaces) {
      setSpace(null);
      setMembers([]);
      setLoading(false);
      return;
    }
    setSpace(membership.spaces);
    const [memberResult, messageResult, activityResult, memoryResult, celebrationResult, callResult] =
      await Promise.all([
        supabase
          .from("space_members")
          .select("user_id, display_name, joined_at")
          .eq("space_id", membership.space_id),
        supabase
          .from("messages")
          .select("id, sender_id, kind, body, created_at")
          .eq("space_id", membership.space_id)
          .is("deleted_at", null)
          .order("created_at", { ascending: true })
          .limit(100),
        supabase
          .from("activities")
          .select("id, title, category, status, scheduled_at")
          .eq("space_id", membership.space_id)
          .order("created_at", { ascending: false }),
        supabase
          .from("memories")
          .select("id, title, caption, memory_date, created_at")
          .eq("space_id", membership.space_id)
          .order("memory_date", { ascending: false }),
        supabase
          .from("celebrations")
          .select("id, title, message, sender_id, recipient_id, created_at")
          .eq("space_id", membership.space_id)
          .order("created_at", { ascending: false }),
        supabase
          .from("calls")
          .select("id, started_by, call_type, status, started_at, ended_at")
          .eq("space_id", membership.space_id)
          .order("started_at", { ascending: false })
          .limit(50),
      ]);
    const failed = [
      memberResult.error,
      messageResult.error,
      activityResult.error,
      memoryResult.error,
      celebrationResult.error,
      callResult.error,
    ].find(Boolean);
    if (failed) setError(errorMessage(failed));
    else {
      setMembers(memberResult.data || []);
      setData({
        messages: messageResult.data || [],
        activities: activityResult.data || [],
        memories: memoryResult.data || [],
        celebrations: celebrationResult.data || [],
        calls: callResult.data || [],
      });
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (user && supabase) loadSpace();
  }, [user, loadSpace]);

  useEffect(() => {
    if (!supabase || !space) return undefined;
    const channel = supabase
      .channel(`space:${space.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages", filter: `space_id=eq.${space.id}` },
        () => loadSpace(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "activities", filter: `space_id=eq.${space.id}` },
        () => loadSpace(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "memories", filter: `space_id=eq.${space.id}` },
        () => loadSpace(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "celebrations", filter: `space_id=eq.${space.id}` },
        () => loadSpace(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "calls", filter: `space_id=eq.${space.id}` },
        (payload) => {
          loadSpace();
          const call = payload.new;
          if (call?.id && call.started_by !== user.id && call.status === "ringing") {
            setIncomingCall(call);
          }
          if (call?.id && call.status !== "ringing" && call.status !== "active") {
            setIncomingCall((current) => (current?.id === call.id ? null : current));
            setActiveCall((current) => (current?.id === call.id ? null : current));
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [space, user, loadSpace]);

  const persist = useCallback((nextData) => {
    setData(nextData);
    if (!supabase) saveDemoData(nextData);
  }, []);

  const addMessage = async (body, kind = "message") => {
    const record = {
      id: crypto.randomUUID(),
      sender_id: user?.id || "fanti",
      kind,
      body: body.trim(),
      created_at: new Date().toISOString(),
    };
    if (supabase && space) {
      const { error: saveError } = await supabase.from("messages").insert({
        space_id: space.id,
        sender_id: user.id,
        kind,
        body: body.trim(),
      });
      if (saveError) throw saveError;
    } else {
      persist({ ...data, messages: [...data.messages, record] });
    }
  };

  const addCelebration = async (title, message) => {
    if (supabase && space) {
      const { error: saveError } = await supabase.from("celebrations").insert({
        space_id: space.id,
        sender_id: user.id,
        recipient_id: partner?.user_id || user.id,
        title,
        message,
      });
      if (saveError) throw saveError;
      await loadSpace();
    } else {
      persist({
        ...data,
        celebrations: [
          {
            id: crypto.randomUUID(),
            title,
            message,
            sender_id: "fanti",
            recipient_id: "vick",
            created_at: new Date().toISOString(),
          },
          ...data.celebrations,
        ],
      });
    }
  };

  const addActivity = async (title, category = "Together") => {
    if (supabase && space) {
      const { error: saveError } = await supabase.from("activities").insert({
        space_id: space.id,
        created_by: user.id,
        title,
        category,
        status: "planned",
      });
      if (saveError) throw saveError;
      await loadSpace();
    } else {
      persist({
        ...data,
        activities: [
          { id: crypto.randomUUID(), title, category, status: "planned", scheduled_at: null },
          ...data.activities,
        ],
      });
    }
  };

  const completeActivity = async (activity) => {
    const status = activity.status === "completed" ? "planned" : "completed";
    if (supabase && space) {
      const { error: saveError } = await supabase
        .from("activities")
        .update({ status, completed_at: status === "completed" ? new Date().toISOString() : null })
        .eq("id", activity.id);
      if (saveError) throw saveError;
      await loadSpace();
    } else {
      persist({
        ...data,
        activities: data.activities.map((item) =>
          item.id === activity.id ? { ...item, status } : item,
        ),
      });
    }
  };

  const addMemory = async (title, caption, memoryDate) => {
    if (supabase && space) {
      const { error: saveError } = await supabase.from("memories").insert({
        space_id: space.id,
        created_by: user.id,
        title,
        caption,
        memory_date: memoryDate,
      });
      if (saveError) throw saveError;
      await loadSpace();
    } else {
      persist({
        ...data,
        memories: [
          {
            id: crypto.randomUUID(),
            title,
            caption,
            memory_date: memoryDate,
            created_at: new Date().toISOString(),
          },
          ...data.memories,
        ],
      });
    }
  };

  const startCall = async (callType) => {
    if (!supabase || !space) {
      setNotice("Connect Supabase to start a private call.");
      return;
    }
    const { data: call, error: callError } = await supabase
      .from("calls")
      .insert({ space_id: space.id, started_by: user.id, call_type: callType, status: "ringing" })
      .select("id, space_id, started_by, call_type, status")
      .single();
    if (callError) setError(errorMessage(callError));
    else setActiveCall({ ...call, isCaller: true });
  };

  const acceptCall = async () => {
    if (!incomingCall) return;
    const call = incomingCall;
    const { error: acceptError } = await supabase
      .from("calls")
      .update({ status: "active" })
      .eq("id", call.id);
    if (acceptError) {
      setError(errorMessage(acceptError));
      return;
    }
    setIncomingCall(null);
    setActiveCall({ ...call, status: "active", isCaller: false });
  };

  const endCall = useCallback(async (callId) => {
    if (supabase && callId) {
      const { error: endError } = await supabase
        .from("calls")
        .update({ status: "ended", ended_at: new Date().toISOString() })
        .eq("id", callId);
      if (endError) setError(errorMessage(endError));
    }
    setActiveCall(null);
    setIncomingCall(null);
  }, []);

  const reportCallFailure = useCallback((callError) => {
    setError(errorMessage(callError));
  }, []);

  const declineCall = async () => {
    if (!incomingCall) return;
    const { error: declineError } = await supabase
      .from("calls")
      .update({ status: "declined", ended_at: new Date().toISOString() })
      .eq("id", incomingCall.id);
    if (declineError) setError(errorMessage(declineError));
    setIncomingCall(null);
  };

  const signOut = async () => {
    if (supabase) {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) setError(errorMessage(signOutError));
    }
    setUser(null);
    setSession(null);
    setSpace(null);
  };

  const runAction = async (action) => {
    setError("");
    try {
      await action();
      return true;
    } catch (actionError) {
      setError(errorMessage(actionError));
      return false;
    }
  };

  if (authLoading) return <LoadingScreen />;
  if (isSupabaseConfigured && !session) {
    return (
      <AuthScreen
        mode={authMode}
        setMode={setAuthMode}
        error={error}
        setError={setError}
        clearError={() => setError("")}
      />
    );
  }
  if (isSupabaseConfigured && user && !space) {
    return (
      <PairingScreen
        name={displayName}
        error={error}
        loading={loading}
        onCreate={async (name) => {
          setError("");
          const { data: inviteCode, error: rpcError } = await supabase.rpc("create_space", { space_name: name });
          if (rpcError) setError(errorMessage(rpcError));
          else setCreatedInviteCode(inviteCode);
          return inviteCode;
        }}
        onJoin={async (code) => {
          setError("");
          const { error: rpcError } = await supabase.rpc("join_space", { submitted_invite_code: code });
          if (rpcError) setError(errorMessage(rpcError));
          else loadSpace();
        }}
        inviteCode={createdInviteCode}
        onContinue={() => {
          setCreatedInviteCode("");
          loadSpace();
        }}
        onSignOut={signOut}
      />
    );
  }

  return (
    <div className="app-shell">
      <Sidebar page={page} setPage={setPage} name={displayName} partner={partnerName} />
      <main className="main-panel">
        <header className="topbar">
          <div className="mobile-brand"><Brand /></div>
          <div className="breadcrumb"><span>Fanti &amp; Vick</span><span className="crumb-dot">/</span>{NAV_ITEMS.find((item) => item.id === page)?.label}</div>
          <div className="topbar-right">
            {!isSupabaseConfigured && <span className="preview-pill"><span /> Preview mode</span>}
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => setNotice("You’re all caught up.")}><Bell size={18} /><i /></button>
            <button className="profile-button" onClick={isSupabaseConfigured ? signOut : () => setNotice("Preview changes are saved in this browser.")} title={isSupabaseConfigured ? "Sign out" : "Preview mode"}>
              <span className="avatar avatar-small">{initials(displayName)}</span>
              <span className="profile-name">{displayName}</span>
              <ChevronDown size={15} />
            </button>
          </div>
        </header>
        {!isSupabaseConfigured && (
          <div className="preview-banner">
            <CircleHelp size={15} />
            <span>Preview mode — your changes stay in this browser. Add Supabase keys to enable private sync and calling.</span>
            <a href="https://supabase.com" target="_blank" rel="noreferrer">Set up Supabase <ArrowUpRight size={13} /></a>
          </div>
        )}
        {error && <div className="alert alert-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
        {notice && <div className="alert alert-success" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss message"><X size={15} /></button></div>}
        <div className="page-content">
          {page === "home" && (
            <HomePage
              name={displayName}
              partner={partnerName}
              data={data}
              setPage={setPage}
              onCelebrate={() => setPage("celebrate")}
              currentUserId={user?.id}
            />
          )}
          {page === "chat" && (
            <ChatPage
              user={user}
              partner={partnerName}
              messages={data.messages}
              calls={data.calls || []}
              onSend={(body, kind) => runAction(() => addMessage(body, kind))}
              onCall={startCall}
            />
          )}
          {page === "together" && (
            <TogetherPage
              activities={data.activities}
              onAdd={(title, category) => runAction(() => addActivity(title, category))}
              onComplete={(activity) => runAction(() => completeActivity(activity))}
            />
          )}
          {page === "memories" && (
            <MemoriesPage
              memories={data.memories}
              onAdd={(title, caption, date) => runAction(() => addMemory(title, caption, date))}
            />
          )}
          {page === "celebrate" && (
            <CelebratePage
              name={partnerName}
              celebrations={data.celebrations}
              onSend={(title, message) =>
                runAction(async () => {
                  await addCelebration(title, message);
                  setPage("home");
                  setNotice("Your love note has been sent 💌");
                })
              }
            />
          )}
        </div>
        <MobileNav page={page} setPage={setPage} />
      </main>
      {incomingCall && (
        <IncomingCall
          call={incomingCall}
          name={partnerName}
          onAccept={acceptCall}
          onDecline={declineCall}
        />
      )}
      {activeCall && (
        <CallRoom
          key={activeCall.id}
          call={activeCall}
          supabase={supabase}
          user={user}
          partner={partnerName}
          onEnd={endCall}
          onFailure={reportCallFailure}
        />
      )}
    </div>
  );
}

function Brand() {
  return (
    <div className="brand-lockup">
      <div className="brand-mark"><Heart size={18} fill="currentColor" strokeWidth={1.6} /></div>
      <div><strong>fanti <span>&amp;</span> vick</strong><small>our little universe</small></div>
    </div>
  );
}

function Sidebar({ page, setPage, name, partner }) {
  return (
    <aside className="sidebar">
      <Brand />
      <div className="space-switcher"><div className="space-symbol"><Heart size={14} fill="currentColor" /></div><div><span>YOUR SHARED SPACE</span><strong>Fanti + Vick</strong></div><ChevronDown size={14} /></div>
      <span className="nav-caption">YOUR SPACE</span>
      <nav className="side-nav" aria-label="Main navigation">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`nav-link ${page === id ? "active" : ""}`} onClick={() => setPage(id)}>
            <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
            {id === "chat" && <span className="nav-unread" />}
          </button>
        ))}
      </nav>
      <div className="side-spacer" />
      <button className="sidebar-prompt" onClick={() => setPage("together")}>
        <div className="prompt-icon"><Sparkles size={16} /></div>
        <span className="prompt-eyebrow">A LITTLE NUDGE</span>
        <strong>Make a tiny plan<br />for this week.</strong>
        <span className="prompt-link">Find an idea <ArrowRight size={13} /></span>
        <div className="prompt-flower">✳</div>
      </button>
      <div className="sidebar-couple">
        <div className="avatar-stack"><span className="avatar avatar-fanti">{initials(name)}</span><span className="avatar avatar-vick">{initials(partner)}</span></div>
        <div><strong>{name} &amp; {partner}</strong><span>Just the two of you <Heart size={10} fill="currentColor" /></span></div>
      </div>
      <div className="sidebar-footer">A little space for a lot of love <Heart size={11} fill="currentColor" /></div>
    </aside>
  );
}

function MobileNav({ page, setPage }) {
  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
        <button key={id} className={page === id ? "active" : ""} onClick={() => setPage(id)}>
          <Icon size={19} /><span>{label === "Our space" ? "Home" : label}</span>
        </button>
      ))}
    </nav>
  );
}

function HomePage({ name, partner, data, setPage, onCelebrate, currentUserId }) {
  const today = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date());
  const latestMemory = data.memories[0];
  const latestMessage = data.messages[data.messages.length - 1];
  const doneCount = data.activities.filter((item) => item.status === "completed").length;
  return (
    <div className="home-page">
      <div className="welcome-row">
        <div><span className="eyebrow">{today.toUpperCase()} <span className="eyebrow-dot">·</span> A GOOD DAY TO BE US</span><h1>Hi, {name}<span className="wave"> ✨</span></h1><p>Your favourite little corner of the world.</p></div>
        <button className="button button-outline" onClick={onCelebrate}><Heart size={16} /> Send a little love</button>
      </div>
      <section className="hero-card">
        <div className="hero-orb orb-one" /><div className="hero-orb orb-two" /><div className="hero-sparkle sparkle-one">✳</div><div className="hero-sparkle sparkle-two">✦</div>
        <div className="hero-content">
          <span className="hero-kicker"><span className="live-dot" /> YOUR OWN LITTLE UNIVERSE</span>
          <h2>All the little things<br />that make <em>us, us.</em></h2>
          <p>Every note, every laugh, every “remember when?”<br className="desktop-break" /> It all belongs here.</p>
          <button className="hero-button" onClick={() => setPage("memories")}>Wander through your memories <ArrowRight size={15} /></button>
        </div>
        <div className="hero-portrait" aria-label={`${name} and ${partner}`}>
          <div className="portrait-ring ring-one" /><div className="portrait-ring ring-two" />
          <div className="portrait-person portrait-left"><span>{initials(name)}</span></div>
          <div className="portrait-person portrait-right"><span>{initials(partner)}</span></div>
          <div className="portrait-heart"><Heart size={19} fill="currentColor" /></div>
          <span className="portrait-caption">{name} <span>&amp;</span> {partner}</span>
          <div className="portrait-star star-a">✦</div><div className="portrait-star star-b">✳</div>
        </div>
      </section>
      <section className="quick-stats">
        <div className="stat-card"><div className="stat-icon stat-rose"><Heart size={17} /></div><div><span>YOUR LITTLE WORLD</span><strong>Just you two</strong></div><span className="stat-note">♡</span></div>
        <div className="stat-card"><div className="stat-icon stat-gold"><Sparkles size={17} /></div><div><span>THINGS YOU’VE DONE</span><strong>{doneCount} sweet {doneCount === 1 ? "thing" : "things"}</strong></div><span className="stat-note">↗</span></div>
        <button className="stat-card stat-action" onClick={() => setPage("together")}><div className="stat-icon stat-lilac"><CalendarDays size={17} /></div><div><span>YOUR NEXT LITTLE ADVENTURE</span><strong>Pick something together</strong></div><ArrowRight size={15} className="stat-arrow" /></button>
      </section>
      <div className="dashboard-grid">
        <section className="content-card latest-card">
          <div className="card-heading"><div><span className="section-kicker">A NOTE FROM THE HEART</span><h3>Little love notes</h3></div><button className="text-link" onClick={() => setPage("chat")}>Open messages <ArrowRight size={14} /></button></div>
          {latestMessage ? (
            <div className="note-preview">
              <div className={`avatar ${latestMessage.sender_id === "fanti" || latestMessage.sender_id === currentUserId ? "avatar-fanti" : "avatar-vick"}`}>{initials(latestMessage.sender_id === "fanti" || latestMessage.sender_id === currentUserId ? name : partner)}</div>
              <div className="note-copy"><div><strong>{latestMessage.sender_id === "fanti" || latestMessage.sender_id === currentUserId ? name : partner}</strong><span>{formatTime(latestMessage.created_at)}</span></div><p>{latestMessage.body}</p></div>
              <Heart className="note-heart" size={16} />
            </div>
          ) : <EmptyState text="Your first note is waiting to be written." />}
          <button className="card-footer-link" onClick={() => setPage("chat")}><Plus size={14} /> Write a note back</button>
        </section>
        <section className="content-card memory-card">
          <div className="card-heading"><div><span className="section-kicker">TUCKED AWAY, FOREVER</span><h3>A memory to keep</h3></div><button className="round-arrow" aria-label="Open memories" onClick={() => setPage("memories")}><ArrowRight size={15} /></button></div>
          {latestMemory ? <div className="memory-feature"><div className="memory-illustration"><div className="memory-sun" /><div className="memory-hill hill-back" /><div className="memory-hill hill-front" /><span>♡</span></div><div className="memory-feature-copy"><strong>{latestMemory.title}</strong><span>{formatDate(latestMemory.memory_date)}</span></div></div> : <EmptyState text="Save a moment you never want to forget." />}
          <button className="card-footer-link" onClick={() => setPage("memories")}><Plus size={14} /> Add to your scrapbook</button>
        </section>
      </div>
      <div className="home-footer"><span>Made for two, kept between you <Heart size={12} fill="currentColor" /></span><button onClick={() => setPage("together")}>A little idea for us <ArrowRight size={13} /></button></div>
    </div>
  );
}

function ChatPage({ user, partner, messages, calls, onSend, onCall }) {
  const [text, setText] = useState("");
  const [loveNote, setLoveNote] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);
  const submit = async (event) => {
    event.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    const sent = await onSend(text, loveNote ? "love_note" : "message");
    if (sent) {
      setText("");
      setLoveNote(false);
    }
    setSending(false);
  };
  const timeline = [
    ...messages.map((message) => ({ ...message, timelineType: "message", timestamp: message.created_at })),
    ...calls.map((call) => ({ ...call, timelineType: "call", timestamp: call.started_at })),
  ].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  return (
    <div className="chat-page">
      <div className="page-title-row"><div><span className="eyebrow">YOUR PRIVATE CORNER</span><h1>Messages</h1><p>Little notes, big feelings. All yours.</p></div><div className="chat-actions"><button className="icon-button call-action" aria-label="Start voice call" title="Voice call" onClick={() => onCall("voice")}><Phone size={17} /></button><button className="icon-button call-action" aria-label="Start video call" title="Video call" onClick={() => onCall("video")}><Video size={18} /></button><button className="button button-rose" onClick={() => setLoveNote(true)}><Heart size={15} /> Write a love note</button></div></div>
      <section className="chat-window">
        <div className="chat-person">
          <div className="avatar avatar-vick">{initials(partner)}</div>
          <div><strong>{partner}</strong><span><i className="online-dot" /> Your favourite person</span></div>
          <div className="chat-person-right"><span>Only you two can see this</span><Heart size={14} /></div>
        </div>
        <div className="chat-date"><span /> A little space for the two of you <span /></div>
        <div className="message-list">
          {timeline.map((item) => {
            if (item.timelineType === "call") {
              return <CallHistoryItem key={item.id} call={item} user={user} partner={partner} />;
            }
            const message = item;
            const own = message.sender_id === (user?.id || "fanti") || message.sender_id === "fanti";
            return (
              <div className={`message-row ${own ? "own" : ""}`} key={message.id}>
                {!own && <div className="avatar avatar-vick message-avatar">{initials(partner)}</div>}
                <div className="message-stack">
                  {message.kind === "love_note" && <span className="love-note-label"><Heart size={11} fill="currentColor" /> A LITTLE LOVE NOTE</span>}
                  <div className={`message-bubble ${message.kind === "love_note" ? "bubble-love-note" : ""}`}>{message.body}</div>
                  <span className="message-time">{formatTime(message.created_at)} {own && <CheckCheck size={12} />}</span>
                </div>
                {own && <div className="avatar avatar-fanti message-avatar">{initials(user?.user_metadata?.display_name || "Fanti")}</div>}
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
        <form className={`composer ${loveNote ? "composer-love" : ""}`} onSubmit={submit}>
          {loveNote && <div className="composer-tag"><Heart size={12} fill="currentColor" /> Sending a love note <button type="button" onClick={() => setLoveNote(false)} aria-label="Cancel love note"><X size={13} /></button></div>}
          <input value={text} onChange={(event) => setText(event.target.value)} placeholder={loveNote ? "Tell them what you love..." : "Write something lovely..."} aria-label="Message" />
          <div className="composer-bottom"><span>Just between the two of you <Heart size={11} /></span><button className="send-button" type="submit" disabled={!text.trim() || sending} aria-label="Send message"><Send size={16} /></button></div>
        </form>
      </section>
      <div className="chat-footnote"><LockIcon /> Your messages stay private, just like your favourite things.</div>
    </div>
  );
}

function TogetherPage({ activities, onAdd, onComplete }) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Date");
  const [filter, setFilter] = useState("all");
  const visible = filter === "all" ? activities : activities.filter((activity) => activity.status === filter);
  const addIdea = (idea) => onAdd(idea.title, idea.category);
  const submit = async (event) => {
    event.preventDefault();
    if (!title.trim()) return;
    const added = await onAdd(title.trim(), category);
    if (added) {
      setTitle("");
      setShowForm(false);
    }
  };
  return (
    <div className="together-page">
      <div className="page-title-row"><div><span className="eyebrow">MAKE A LITTLE MAGIC</span><h1>Together</h1><p>Small plans make the sweetest memories.</p></div><button className="button button-rose" onClick={() => setShowForm((value) => !value)}><Plus size={16} /> Plan something</button></div>
      <div className="together-banner"><div className="banner-spark">✳</div><div><span className="section-kicker">A LITTLE IDEA TO GET YOU STARTED</span><strong>{ACTIVITY_IDEAS[(new Date().getDate() - 1) % ACTIVITY_IDEAS.length].title}</strong></div><button onClick={() => addIdea(ACTIVITY_IDEAS[(new Date().getDate() - 1) % ACTIVITY_IDEAS.length])}>Save this idea <ArrowRight size={14} /></button></div>
      {showForm && <form className="inline-form activity-form" onSubmit={submit}><div className="form-heading"><strong>Make a plan of your own</strong><button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Close"><X size={16} /></button></div><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What should the two of you do?" required maxLength={140} /><div className="form-actions"><select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Activity category"><option>Date</option><option>Talk</option><option>Create</option><option>Connect</option></select><button className="button button-rose" type="submit"><Plus size={14} /> Save idea</button></div></form>}
      <div className="section-toolbar"><div><span className="section-kicker">YOUR SHARED LIST</span><h2>Little plans, big memories <span>{activities.length}</span></h2></div><div className="filter-tabs"><button className={filter === "all" ? "selected" : ""} onClick={() => setFilter("all")}>Everything</button><button className={filter === "planned" ? "selected" : ""} onClick={() => setFilter("planned")}>Coming up</button><button className={filter === "completed" ? "selected" : ""} onClick={() => setFilter("completed")}>Done</button></div></div>
      <div className="activity-list">
        {visible.map((activity, index) => <ActivityCard key={activity.id} activity={activity} index={index} onComplete={() => onComplete(activity)} />)}
        {!visible.length && <EmptyCard icon={<Sparkles size={20} />} title="A fresh little start" text="Add an idea and make it yours." />}
      </div>
    </div>
  );
}

function CallHistoryItem({ call, user, partner }) {
  const outgoing = call.started_by === (user?.id || "fanti") || call.started_by === "fanti";
  const missed = call.status === "missed" || call.status === "declined";
  const Icon = call.call_type === "video" ? Video : Phone;
  const label = call.status === "declined"
    ? `Call declined · ${call.call_type}`
    : call.status === "missed"
      ? `Missed ${call.call_type} call`
      : `${call.call_type === "video" ? "Video" : "Voice"} call`;
  return (
    <div className={`call-history-row ${outgoing ? "own" : ""}`}>
      {!outgoing && <div className="avatar avatar-vick message-avatar">{initials(partner)}</div>}
      <div className="call-history-card">
        <div className={`call-history-icon ${missed ? "call-missed" : ""}`}><Icon size={15} /></div>
        <div><strong>{label}</strong><span>{outgoing ? "Outgoing" : "Incoming"} · {formatTime(call.started_at)}</span></div>
      </div>
      {outgoing && <div className="avatar avatar-fanti message-avatar">{initials(user?.user_metadata?.display_name || "Fanti")}</div>}
    </div>
  );
}

function ActivityCard({ activity, index, onComplete }) {
  const colors = ["activity-peach", "activity-lilac", "activity-sage", "activity-gold"];
  return (
    <article className={`activity-card ${activity.status === "completed" ? "activity-done" : ""}`}>
      <button className={`activity-check ${activity.status === "completed" ? "checked" : ""}`} aria-label={activity.status === "completed" ? "Mark as planned" : "Mark as done"} onClick={onComplete}>{activity.status === "completed" && <Check size={15} />}</button>
      <div className={`activity-art ${colors[index % colors.length]}`}><span>{activity.category === "Date" ? "♡" : activity.category === "Talk" ? "···" : activity.category === "Create" ? "✳" : "✦"}</span><div /></div>
      <div className="activity-copy"><span className="activity-category">{activity.category || "Together"} <i>·</i> {activity.status === "completed" ? "Made a memory" : "On your list"}</span><strong>{activity.title}</strong>{activity.scheduled_at && <span className="activity-schedule"><CalendarDays size={13} /> {formatDate(activity.scheduled_at.slice(0, 10))}</span>}</div>
      <button className="more-button" aria-label="More options"><MoreHorizontal size={18} /></button>
    </article>
  );
}

function MemoriesPage({ memories, onAdd }) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const submit = async (event) => {
    event.preventDefault();
    if (!title.trim()) return;
    const added = await onAdd(title.trim(), caption.trim(), date);
    if (added) {
      setTitle("");
      setCaption("");
      setShowForm(false);
    }
  };
  return (
    <div className="memories-page">
      <div className="page-title-row"><div><span className="eyebrow">THE GOOD OLD DAYS (AND TODAY)</span><h1>Your memories</h1><p>A scrapbook for all the moments that feel like you.</p></div><button className="button button-rose" onClick={() => setShowForm((value) => !value)}><Plus size={16} /> Save a memory</button></div>
      <div className="memory-intro"><div className="memory-intro-art"><span>✿</span><Heart size={19} fill="currentColor" /></div><div><span className="section-kicker">A PLACE TO COME BACK TO</span><strong>Some moments deserve their own little shelf.</strong><p>Keep the big milestones and the small, ordinary magic.</p></div></div>
      {showForm && <form className="inline-form memory-form" onSubmit={submit}><div className="form-heading"><strong>Save a moment</strong><button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Close"><X size={16} /></button></div><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give this memory a name" required maxLength={100} /><textarea value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="What made it special?" rows={3} maxLength={500} /><div className="form-actions"><label className="date-input-label">When was it? <input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label><button className="button button-rose" type="submit"><Heart size={14} /> Keep this memory</button></div></form>}
      <div className="section-toolbar"><div><span className="section-kicker">YOUR SCRAPBOOK</span><h2>Moments to keep <span>{memories.length}</span></h2></div><span className="sort-label"><Clock3 size={14} /> Newest first</span></div>
      <div className="memory-grid">
        {memories.map((memory, index) => <article className={`memory-tile memory-tile-${index % 4}`} key={memory.id}><div className="memory-tile-art"><div className="tile-sun" /><div className="tile-shape shape-back" /><div className="tile-shape shape-front" /><span>{index % 2 ? "✳" : "♡"}</span></div><div className="memory-tile-copy"><span>{formatDate(memory.memory_date)}</span><strong>{memory.title}</strong><p>{memory.caption || "A little moment, kept close."}</p></div></article>)}
        {!memories.length && <EmptyCard icon={<Image size={20} />} title="Your scrapbook starts here" text="Save a favourite moment to keep it close." />}
      </div>
    </div>
  );
}

function CelebratePage({ name, celebrations, onSend }) {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const starters = ["Something I admire about you", "A tiny thing you do that I love", "I feel lucky because…"];
  const submit = async (event) => {
    event.preventDefault();
    if (!title.trim() || !message.trim()) return;
    setSending(true);
    const sent = await onSend(title.trim(), message.trim());
    if (sent) {
      setTitle("");
      setMessage("");
    }
    setSending(false);
  };
  return (
    <div className="celebrate-page">
      <div className="page-title-row"><div><span className="eyebrow">SAY THE LOVELY THING</span><h1>Celebrate {name}</h1><p>There’s always a reason to remind them they’re wonderful.</p></div><div className="celebrate-sparkle">✷</div></div>
      <div className="celebrate-layout">
        <form className="celebrate-compose" onSubmit={submit}><span className="section-kicker">A NOTE FROM YOU</span><h2>Tell them what makes<br />them <em>one of a kind.</em></h2><label>Give your note a little title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="The way you make me laugh" maxLength={80} required /></label><label>Put it into words<textarea value={message} onChange={(event) => setMessage(event.target.value)} placeholder="I love how you..." rows={5} maxLength={600} required /></label><div className="starter-prompts"><span>NEED A START?</span>{starters.map((starter) => <button key={starter} type="button" onClick={() => setTitle(starter)}>{starter}</button>)}</div><button className="button button-rose celebrate-send" type="submit" disabled={sending}><Heart size={15} fill="currentColor" /> Send this little love</button><span className="private-note"><LockIcon /> Only the two of you can see these.</span></form>
        <div className="celebration-history"><div className="card-heading"><div><span className="section-kicker">KIND WORDS, KEPT CLOSE</span><h3>Little celebrations</h3></div><span className="celebration-count">{celebrations.length}</span></div>{celebrations.length ? celebrations.map((item) => <article className="celebration-item" key={item.id}><div className="celebration-heart"><Heart size={15} fill="currentColor" /></div><div><span>{item.title}</span><p>{item.message}</p><small>{formatDate(item.created_at.slice(0, 10))}</small></div></article>) : <EmptyState text="Your first kind note will live here." />}</div>
      </div>
    </div>
  );
}

function AuthScreen({ mode, setMode, error, setError, clearError }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const submit = async (event) => {
    event.preventDefault();
    setPending(true);
    clearError();
    setNotice("");
    const result =
      mode === "signup"
        ? await supabase.auth.signUp({ email, password, options: { data: { display_name: name.trim() } } })
        : await supabase.auth.signInWithPassword({ email, password });
    if (result.error) setError(result.error.message);
    else if (mode === "signup" && !result.data.session) setNotice("Check your email to confirm your account, then come back to sign in.");
    setPending(false);
  };
  return (
    <div className="auth-shell"><div className="auth-art"><Brand /><div className="auth-art-copy"><span>MADE FOR TWO</span><h1>A little space<br />for a lot of <em>love.</em></h1><p>Messages, memories, tiny plans, and the moments that make your story yours.</p><div className="auth-art-hearts"><Heart size={19} fill="currentColor" /><span>✦</span><Heart size={11} fill="currentColor" /></div></div><div className="auth-art-footer">Fanti <span>♡</span> Vick · your private little universe</div></div><div className="auth-form-side"><div className="auth-form-wrap"><div className="mobile-auth-brand"><Brand /></div><span className="section-kicker">{mode === "signup" ? "LET’S MAKE THIS YOURS" : "WELCOME BACK, LOVE"}</span><h2>{mode === "signup" ? "Start your little world." : "Come on in."}</h2><p>{mode === "signup" ? "Create your account, then invite your person." : "Your favourite corner is right where you left it."}</p><form onSubmit={submit}>{mode === "signup" && <label>Your name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Fanti" autoComplete="name" required maxLength={60} /></label>}<label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required /></label><label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={8} required /></label>{error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="form-notice" role="status">{notice}</div>}<button className="button button-rose auth-submit" type="submit" disabled={pending}>{pending ? "One moment..." : mode === "signup" ? "Create my account" : "Sign in"} <ArrowRight size={15} /></button></form><div className="auth-switch">{mode === "signup" ? "Already have an account?" : "New to your little universe?"}<button onClick={() => { clearError(); setMode(mode === "signup" ? "signin" : "signup"); }}>{mode === "signup" ? "Sign in" : "Create an account"}</button></div><span className="auth-privacy"><LockIcon /> Your space is private and only shared with your person.</span></div></div></div>
  );
}

function PairingScreen({ name, error, loading, onCreate, onJoin, inviteCode, onContinue, onSignOut }) {
  const [tab, setTab] = useState("create");
  const [spaceName, setSpaceName] = useState("Fanti + Vick");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const create = async (event) => {
    event.preventDefault();
    setPending(true);
    await onCreate(spaceName);
    setPending(false);
  };
  const join = async (event) => {
    event.preventDefault();
    setPending(true);
    await onJoin(code.trim());
    setPending(false);
  };
  return (
    <div className="pairing-shell"><header><Brand /><button className="text-link" onClick={onSignOut}><LogOut size={14} /> Sign out</button></header><main className="pairing-main"><div className="pairing-icon"><Heart size={27} fill="currentColor" /></div><span className="eyebrow">FIRST, MAKE IT YOURS</span><h1>Welcome, {name}.</h1><p className="pairing-lead">Create a shared space and invite your person, or join the one they’ve already made.</p>{inviteCode ? <div className="invite-created"><span>Share this one-time code with your person</span><strong>{inviteCode}</strong><button type="button" onClick={() => navigator.clipboard.writeText(inviteCode)}>Copy invite code</button><button type="button" className="button button-rose" onClick={onContinue}>Go to our space <ArrowRight size={15} /></button></div> : <><div className="pairing-tabs"><button className={tab === "create" ? "selected" : ""} onClick={() => setTab("create")}>Create your space</button><button className={tab === "join" ? "selected" : ""} onClick={() => setTab("join")}>I have an invite</button></div>{tab === "create" ? <form onSubmit={create} className="pairing-form"><label>Give your space a name<input value={spaceName} onChange={(event) => setSpaceName(event.target.value)} required maxLength={60} /></label>{error && <div className="form-error">{error}</div>}<button className="button button-rose" disabled={pending || loading}>{pending ? "Making your space..." : "Create our space"} <ArrowRight size={15} /></button><span className="pairing-hint">You can invite your person with a one-time code next.</span></form> : <form onSubmit={join} className="pairing-form"><label>Invite code<input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="PASTE YOUR CODE" required maxLength={16} /></label>{error && <div className="form-error">{error}</div>}<button className="button button-rose" disabled={pending || loading}>{pending ? "Joining..." : "Join our space"} <ArrowRight size={15} /></button></form>}</>}<span className="pairing-bottom"><LockIcon /> Just two people. A private space.</span></main></div>
  );
}

function IncomingCall({ call, name, onAccept, onDecline }) {
  return <div className="incoming-backdrop"><div className="incoming-card"><div className="incoming-pulse"><span className="avatar avatar-vick">{initials(name)}</span></div><span className="section-kicker">YOUR PERSON IS CALLING</span><h2>{name}</h2><p>Incoming {call.call_type} call</p><div className="incoming-actions"><button className="decline-call" onClick={onDecline} aria-label="Decline call"><Phone size={19} /></button><button className="accept-call" onClick={onAccept} aria-label="Answer call"><Phone size={19} /></button></div></div></div>;
}

function CallRoom({ call, supabase: client, user, partner, onEnd, onFailure }) {
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(call.call_type === "video");
  const [speakerOn, setSpeakerOn] = useState(true);
  const [remoteReady, setRemoteReady] = useState(false);
  const [callError, setCallError] = useState("");
  const channelRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudio = useRef(null);
  const pendingCandidates = useRef([]);

  useEffect(() => {
    let mounted = true;
    let offerInProgress = false;
    const setup = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: call.call_type === "video",
        });
        if (!mounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideo.current) localVideo.current.srcObject = stream;
        const turnUrl = import.meta.env.VITE_TURN_URL;
        const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
        if (turnUrl && import.meta.env.VITE_TURN_USERNAME && import.meta.env.VITE_TURN_CREDENTIAL) {
          iceServers.push({
            urls: turnUrl,
            username: import.meta.env.VITE_TURN_USERNAME,
            credential: import.meta.env.VITE_TURN_CREDENTIAL,
          });
        }
        const peer = new RTCPeerConnection({ iceServers });
        peerRef.current = peer;
        stream.getTracks().forEach((track) => peer.addTrack(track, stream));
        peer.ontrack = (event) => {
          if (event.track.kind === "video") setRemoteReady(true);
          if (remoteVideo.current) remoteVideo.current.srcObject = event.streams[0];
          if (remoteAudio.current) remoteAudio.current.srcObject = event.streams[0];
        };
        peer.onconnectionstatechange = () => {
          if (peer.connectionState === "connected") setConnected(true);
          if (["failed", "disconnected"].includes(peer.connectionState)) {
            setCallError("The connection was interrupted. Try ending and starting the call again.");
          }
        };
        const channel = client.channel(`call:${call.id}`, {
          config: { broadcast: { self: false }, private: true },
        });
        channelRef.current = channel;
        const sendSignal = (payload) => channel.send({
          type: "broadcast",
          event: "signal",
          payload: { ...payload, sender_id: user.id },
        });
        peer.onicecandidate = (event) => {
          if (event.candidate) sendSignal({ kind: "candidate", candidate: event.candidate.toJSON() });
        };
        channel.on("broadcast", { event: "signal" }, async ({ payload }) => {
          if (!mounted || payload?.sender_id === user.id) return;
          try {
            if (payload.kind === "ready" && call.isCaller && !offerInProgress) {
              offerInProgress = true;
              const offer = await peer.createOffer();
              await peer.setLocalDescription(offer);
              await sendSignal({ kind: "offer", description: peer.localDescription });
            } else if (payload.kind === "offer" && !call.isCaller) {
              await peer.setRemoteDescription(payload.description);
              const answer = await peer.createAnswer();
              await peer.setLocalDescription(answer);
              await sendSignal({ kind: "answer", description: peer.localDescription });
              for (const candidate of pendingCandidates.current) await peer.addIceCandidate(candidate);
              pendingCandidates.current = [];
            } else if (payload.kind === "answer" && call.isCaller) {
              await peer.setRemoteDescription(payload.description);
              for (const candidate of pendingCandidates.current) await peer.addIceCandidate(candidate);
              pendingCandidates.current = [];
            } else if (payload.kind === "candidate") {
              const candidate = new RTCIceCandidate(payload.candidate);
              if (peer.remoteDescription) await peer.addIceCandidate(candidate);
              else pendingCandidates.current.push(candidate);
            } else if (payload.kind === "ended") {
              onEnd(call.id);
            }
          } catch (signalError) {
            if (mounted) setCallError(errorMessage(signalError));
          }
        });
        channel.subscribe((status) => {
          if (status === "SUBSCRIBED" && !call.isCaller) sendSignal({ kind: "ready" });
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            setCallError("Could not establish a secure call channel. Check your Supabase Realtime setup.");
          }
        });
      } catch (mediaError) {
        if (mounted) {
          setCallError(
            mediaError.name === "NotAllowedError"
              ? "Allow microphone and camera access to use calls."
              : errorMessage(mediaError),
          );
          onFailure(mediaError);
        }
      }
    };
    setup();
    return () => {
      mounted = false;
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      peerRef.current?.close();
      if (channelRef.current) client.removeChannel(channelRef.current);
    };
  }, [call.id, call.call_type, call.isCaller, client, user.id]);

  const toggleMic = () => {
    const next = !muted;
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
    setMuted(next);
  };
  const toggleCamera = () => {
    const next = !cameraOn;
    localStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = next; });
    setCameraOn(next);
  };
  useEffect(() => {
    if (remoteAudio.current) remoteAudio.current.volume = speakerOn ? 1 : 0;
  }, [speakerOn, connected]);
  const hangUp = async () => {
    await channelRef.current?.send({ type: "broadcast", event: "signal", payload: { kind: "ended", sender_id: user.id } });
    onEnd(call.id);
  };
  return (
    <div className="call-backdrop"><section className={`call-room ${call.call_type === "video" ? "video-room" : "voice-room"}`}>
      <div className="call-room-top"><Brand /><button className="icon-button" onClick={hangUp} aria-label="End call"><X size={18} /></button></div>
      <audio ref={remoteAudio} autoPlay playsInline />
      {call.call_type === "video" && <div className={`remote-video-wrap ${remoteReady ? "has-remote" : ""}`}><video ref={remoteVideo} autoPlay muted playsInline /><div className="remote-placeholder"><div className="call-avatar-large">{initials(partner)}</div><strong>{partner}</strong><span>{connected ? "Together, even from here." : "Waiting for them to join..."}</span></div><div className="local-video-wrap"><video ref={localVideo} autoPlay muted playsInline /></div></div>}
      {call.call_type === "voice" && <div className="voice-call-center"><div className="call-avatar-large">{initials(partner)}</div><span className="section-kicker">{connected ? "CONNECTED, JUST LIKE THAT" : "A LITTLE MOMENT TOGETHER"}</span><h2>{partner}</h2><p>{callError || (connected ? "Your call is connected." : "Waiting for them to join...")}</p><div className="voice-wave"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div></div>}
      {call.call_type === "video" && callError && <p className="call-error">{callError}</p>}
      <div className="call-controls"><button className={muted ? "control-muted" : ""} onClick={toggleMic} aria-label={muted ? "Unmute microphone" : "Mute microphone"}><Mic size={18} /><span>{muted ? "Unmute" : "Mute"}</span></button>{call.call_type === "video" && <button className={!cameraOn ? "control-muted" : ""} onClick={toggleCamera} aria-label={cameraOn ? "Turn camera off" : "Turn camera on"}><Video size={18} /><span>Camera</span></button>}<button className="hangup-button" onClick={hangUp} aria-label="End call"><Phone size={19} /></button>{call.call_type === "voice" && <button className={!speakerOn ? "control-muted" : ""} onClick={() => setSpeakerOn(!speakerOn)} aria-label="Toggle speaker"><span className="speaker-glyph">◖</span><span>Speaker</span></button>}</div>
    </section></div>
  );
}

function LoadingScreen() {
  return <div className="loading-screen"><div className="loading-mark"><Heart size={22} fill="currentColor" /></div><span>Making your little space...</span></div>;
}

function EmptyState({ text }) {
  return <div className="empty-state"><div className="empty-heart"><Heart size={15} /></div><p>{text}</p></div>;
}

function EmptyCard({ icon, title, text }) {
  return <div className="empty-card"><div>{icon}</div><strong>{title}</strong><span>{text}</span></div>;
}

function LockIcon() {
  return <LockKeyhole className="lock-icon" size={12} aria-hidden="true" />;
}

function initials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "♡";
}

export default App;
