import { useEffect, useState } from "react";
import { Navigate, NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import { CalendarDays, HeartPulse, LogOut, Stethoscope, UserRound } from "lucide-react";
import { api, session } from "./api";

const roleLabels = {
  patient: "Patient",
  doctor: "Doctor",
  receptionist: "Receptionist",
};

function validRole(value) {
  return value === "patient" || value === "doctor" || value === "receptionist";
}

function dateOffset(offset = 0) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function ProtectedRoute({ role, children }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);

  useEffect(() => {
    const token = session.getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api.me()
      .then(({ user: currentUser }) => setUser(currentUser))
      .catch(() => session.clear())
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="role-loading">Checking secure access…</div>;
  if (!session.getToken() || !user) return <Navigate to={`/login/${role}`} replace />;
  if (user.role !== role) return <Navigate to={`/${user.role}/dashboard`} replace />;
  return children;
}

export function RoleSelect() {
  return (
    <main className="role-page role-select-page">
      <header className="role-header">
        <NavLink className="role-brand" to="/"><HeartPulse size={20} /> CareConnect</NavLink>
        <NavLink className="role-back" to="/">Back to website</NavLink>
      </header>
      <section className="role-select-card">
        <div className="role-eyebrow">SECURE HOSPITAL PORTAL</div>
        <h1>Choose your role</h1>
        <p>Select the account type you want to access.</p>
        <div className="role-grid">
          {["patient", "doctor", "receptionist"].map((role) => (
            <NavLink key={role} to={`/login/${role}`} className="role-option">
              <span>{role === "patient" ? <UserRound /> : role === "doctor" ? <Stethoscope /> : <CalendarDays />}</span>
              <strong>{roleLabels[role]}</strong>
              <small>
                {role === "patient" ? "Book and manage visits" : role === "doctor" ? "Review appointments and patients" : "Manage bookings and daily flow"}
              </small>
            </NavLink>
          ))}
        </div>
      </section>
    </main>
  );
}

export function RoleAuth() {
  const params = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const role = params.role;
  const [mode, setMode] = useState(location.pathname.startsWith("/signup/") ? "signup" : "login");
  const [challenge, setChallenge] = useState(null);
  const [error, setError] = useState("");

  if (!validRole(role)) return <Navigate to="/role-select" replace />;

  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError("");
    try {
      if (challenge) {
        const response = await api.verifyOtp(challenge.challengeId, String(data.get("otp")));
        session.setToken(response.token);
      } else {
        const phone = String(data.get("phone"));
        const result = mode === "signup"
          ? await api.startSignup(String(data.get("name")), String(data.get("email")), String(data.get("password")), phone, role)
          : await api.startLogin(String(data.get("email")), String(data.get("password")), phone, role);
        setChallenge(result);
        return;
      }
      navigate(`/${role}/dashboard`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Authentication failed.");
    }
  }

  async function resendOtp() {
    if (!challenge) return;
    setError("");
    try {
      setChallenge(await api.resendOtp(challenge.challengeId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not resend the OTP.");
    }
  }

  return (
    <main className="role-page auth-page">
      <header className="role-header">
        <NavLink className="role-brand" to="/"><HeartPulse size={20} /> CareConnect</NavLink>
        <NavLink className="role-back" to="/role-select">Change role</NavLink>
      </header>
      <section className="role-auth-card">
        <div className="role-icon">{role === "patient" ? <UserRound /> : role === "doctor" ? <Stethoscope /> : <CalendarDays />}</div>
        <div className="role-eyebrow">{roleLabels[role].toUpperCase()} PORTAL</div>
        <h1>
          {challenge ? "Verify your phone" : mode === "signup" ? `Create ${roleLabels[role].toLowerCase()} account` : `Sign in as ${roleLabels[role].toLowerCase()}`}
        </h1>
        <form
          key={`${role}-${mode}-${challenge ? "otp" : "credentials"}`}
          className="role-form"
          onSubmit={submit}
        >
          {challenge ? (
            <>
              <p className="otp-copy">Enter the code sent to {challenge.maskedPhone}. It expires in {Math.ceil(challenge.expiresInSeconds / 60)} minutes.</p>
              <label>One-time password<input name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4,8}" maxLength={8} required /></label>
              <button className="otp-resend" type="button" onClick={() => void resendOtp()}>Resend code</button>
            </>
          ) : (
            <>
              {mode === "signup" && (
                <label>
                  Full name
                  <input
                    name="name"
                    placeholder={role === "doctor" ? "Dr. Maya Shah" : ""}
                    minLength={2}
                    maxLength={80}
                    required
                  />
                  {role === "doctor" && <small className="role-hint">Use the same name listed in the doctor directory.</small>}
                </label>
              )}
              <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
              <label>Mobile number<input name="phone" type="tel" autoComplete="tel" placeholder="10-digit number or +country code" minLength={8} maxLength={20} required /></label>
              <label>Password<input name="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode === "signup" ? 8 : 1} maxLength={72} required /></label>
            </>
          )}
          {error && <div className="role-alert role-alert-error">{error}</div>}
          <button className="role-submit" type="submit">{challenge ? mode === "signup" ? "Verify & create account" : "Verify & sign in" : "Send OTP"}</button>
        </form>
        <button className="role-switch" onClick={() => { setChallenge(null); setMode(mode === "signup" ? "login" : "signup"); setError(""); }}>
          {challenge ? "Start over" : mode === "signup" ? "Already have an account? Sign in" : "Need an account? Create one"}
        </button>
      </section>
    </main>
  );
}

function DashboardShell({ role, title, children }) {
  const navigate = useNavigate();

  async function logout() {
    try { await api.logout(); } catch { /* Browser logout must still succeed. */ }
    session.clear();
    navigate("/role-select");
  }

  return (
    <main className="dashboard-page">
      <aside className="dashboard-sidebar">
        <NavLink className="role-brand" to="/"><HeartPulse size={20} /> CareConnect</NavLink>
        <div className="dashboard-role">{roleLabels[role]} dashboard</div>
        <button className="dashboard-logout" onClick={() => void logout()}><LogOut size={16} /> Sign out</button>
      </aside>
      <section className="dashboard-content">
        <header className="dashboard-header"><div><span>HOSPITAL PORTAL</span><h1>{title}</h1></div></header>
        {children}
      </section>
    </main>
  );
}

export function DoctorDashboard() {
  const [doctor, setDoctor] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [stats, setStats] = useState({ today: 0, upcoming: 0 });
  const [date, setDate] = useState(() => dateOffset(1));
  const [availability, setAvailability] = useState({ status: "available", breaks: [] });
  const [breakStart, setBreakStart] = useState("12:00");
  const [breakEnd, setBreakEnd] = useState("13:00");
  const [error, setError] = useState("");
  const [availabilityError, setAvailabilityError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityLoaded, setAvailabilityLoaded] = useState(false);

  useEffect(() => {
    api.doctorDashboard()
      .then((result) => {
        setDoctor(result.doctor);
        setAppointments(result.appointments);
        setStats(result.stats);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load dashboard."));
  }, []);

  useEffect(() => {
    let active = true;
    setAvailabilityLoading(true);
    setAvailabilityLoaded(false);
    setAvailabilityError("");
    api.doctorAvailability(date)
      .then(({ availability: current }) => {
        if (active) {
          setAvailability(current);
          setAvailabilityLoaded(true);
        }
      })
      .catch((reason) => {
        if (active) setAvailabilityError(reason instanceof Error ? reason.message : "Unable to load availability.");
      })
      .finally(() => {
        if (active) setAvailabilityLoading(false);
      });
    return () => { active = false; };
  }, [date]);

  function addBreak() {
    setAvailabilityError("");
    setNotice("");
    if (breakStart >= breakEnd) {
      setAvailabilityError("Break end must be later than its start.");
      return;
    }
    const overlaps = availability.breaks.some(({ start, end }) => breakStart < end && breakEnd > start);
    if (overlaps) {
      setAvailabilityError("Break times cannot overlap.");
      return;
    }
    setAvailability((current) => ({
      ...current,
      breaks: [...current.breaks, { start: breakStart, end: breakEnd }].sort((a, b) => a.start.localeCompare(b.start)),
    }));
  }

  async function saveAvailability() {
    setSaving(true);
    setAvailabilityError("");
    setNotice("");
    try {
      const breaks = availability.status === "leave" ? [] : availability.breaks;
      const result = await api.saveDoctorAvailability({ date, status: availability.status, breaks });
      setAvailability(result.availability);
      setNotice("Availability saved. Patients and reception can now see this schedule.");
    } catch (reason) {
      setAvailabilityError(reason instanceof Error ? reason.message : "Could not save availability.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardShell role="doctor" title={doctor?.name ? `${doctor.name} dashboard` : "Doctor dashboard"}>
      <div className="dashboard-stats">
        <article><span>Today's visits</span><strong>{stats.today}</strong></article>
        <article><span>Upcoming visits</span><strong>{stats.upcoming}</strong></article>
      </div>
      {error && <div className="role-alert role-alert-error">{error}</div>}
      <section className="dashboard-table-card availability-card">
        <h2>Set availability</h2>
        <p className="availability-help">Set a date to available or on leave, and add break periods. Changes apply to patient booking and receptionist schedules.</p>
        <label className="availability-field">
          Date
          <input type="date" min={dateOffset(0)} max={dateOffset(60)} value={date} onChange={(event) => {
            setAvailabilityLoaded(false);
            setDate(event.target.value);
          }} />
        </label>
        {availabilityLoading && <p className="availability-help">Loading this date's schedule…</p>}
        <label className="availability-field">
          Day status
          <select
            value={availability.status}
            disabled={!availabilityLoaded}
            onChange={(event) => setAvailability((current) => ({
              ...current,
              status: event.target.value,
              breaks: event.target.value === "leave" ? [] : current.breaks,
            }))}
          >
            <option value="available">Available</option>
            <option value="leave">On leave</option>
          </select>
        </label>
        {availability.status === "available" && (
          <div className="break-editor">
            <div className="break-inputs">
              <label className="availability-field">Break starts<input type="time" min="09:00" max="15:30" step="1800" value={breakStart} disabled={!availabilityLoaded} onChange={(event) => setBreakStart(event.target.value)} /></label>
              <label className="availability-field">Break ends<input type="time" min="09:30" max="16:00" step="1800" value={breakEnd} disabled={!availabilityLoaded} onChange={(event) => setBreakEnd(event.target.value)} /></label>
              <button className="availability-button availability-button-secondary" type="button" disabled={!availabilityLoaded} onClick={addBreak}>Add break</button>
            </div>
            {availability.breaks.length > 0 ? (
              <ul className="break-list">
                {availability.breaks.map((breakTime) => (
                  <li key={`${breakTime.start}-${breakTime.end}`}>
                    {breakTime.start}–{breakTime.end}
                    <button type="button" disabled={!availabilityLoaded} onClick={() => setAvailability((current) => ({
                      ...current,
                      breaks: current.breaks.filter((item) => item !== breakTime),
                    }))}>Remove</button>
                  </li>
                ))}
              </ul>
            ) : <p className="availability-help">No breaks set for this date.</p>}
          </div>
        )}
        {availabilityError && <div className="role-alert role-alert-error">{availabilityError}</div>}
        {notice && <div className="role-alert role-alert-success">{notice}</div>}
        <button className="availability-button" type="button" onClick={() => void saveAvailability()} disabled={saving || !availabilityLoaded}>
          {saving ? "Saving…" : availabilityLoading ? "Loading…" : "Save availability"}
        </button>
      </section>
      <AppointmentTable appointments={appointments} />
    </DashboardShell>
  );
}

export function ReceptionistDashboard() {
  const [appointments, setAppointments] = useState([]);
  const [appointmentDate, setAppointmentDate] = useState("");
  const [stats, setStats] = useState({ confirmed: 0, cancelled: 0, total: 0 });
  const [date, setDate] = useState(() => dateOffset(1));
  const [doctorSchedules, setDoctorSchedules] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api.receptionistDashboard()
      .then((result) => { setAppointments(result.appointments); setStats(result.stats); })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load dashboard."));
  }, []);

  useEffect(() => {
    let active = true;
    api.receptionistAvailability(date)
      .then((result) => {
        if (active) setDoctorSchedules(result.doctors);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load doctor availability.");
      });
    return () => { active = false; };
  }, [date]);

  return (
    <DashboardShell role="receptionist" title="Reception desk">
      <div className="dashboard-stats">
        <article><span>Total appointments</span><strong>{stats.total}</strong></article>
        <article><span>Confirmed</span><strong>{stats.confirmed}</strong></article>
        <article><span>Cancelled</span><strong>{stats.cancelled}</strong></article>
      </div>
      {error && <div className="role-alert role-alert-error">{error}</div>}
      <section className="dashboard-table-card availability-card">
        <h2>Doctor availability</h2>
        <label className="availability-field">
          Schedule date
          <input type="date" min={dateOffset(0)} max={dateOffset(60)} value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        {doctorSchedules.length ? (
          <div className="availability-table">
            {doctorSchedules.map((schedule) => (
              <article className="availability-row" key={schedule.doctorId}>
                <strong>{schedule.name}</strong>
                <span className={`status status-${schedule.status}`}>{schedule.status === "leave" ? "On leave" : "Available"}</span>
                <span>{schedule.breaks.length ? `Break: ${schedule.breaks.map(({ start, end }) => `${start}–${end}`).join(", ")}` : "No breaks"}</span>
                <span>{schedule.status === "leave" ? "No slots" : `${schedule.availableSlots.length} open slots`}</span>
              </article>
            ))}
          </div>
        ) : <div className="dashboard-empty">No doctor schedules for this date.</div>}
      </section>
      <AppointmentTable
        appointments={appointments}
        dateFilter={appointmentDate}
        onDateFilterChange={setAppointmentDate}
      />
    </DashboardShell>
  );
}

function AppointmentTable({ appointments, dateFilter, onDateFilterChange }) {
  const visibleAppointments = dateFilter
    ? appointments.filter((appointment) => appointment.date === dateFilter)
    : appointments;

  return (
    <section className="dashboard-table-card">
      <h2>Appointments</h2>
      {onDateFilterChange && (
        <label className="availability-field">
          Filter by date
          <input
            type="date"
            value={dateFilter}
            onChange={(event) => onDateFilterChange(event.target.value)}
          />
        </label>
      )}
      {visibleAppointments.length ? (
        <div className="dashboard-table">
          <div className="dashboard-table-head"><span>Patient</span><span>Doctor</span><span>Schedule date</span><span>Time</span><span>Status</span></div>
          {visibleAppointments.map((appointment) => (
            <div className="dashboard-table-row" key={appointment.id}>
              <span>{appointment.patientName || "Unknown patient"}</span>
              <span>{appointment.doctor?.name || "Assigned doctor"}</span>
              <span>{appointment.date}</span>
              <span>{appointment.time}</span>
              <span className={`status status-${appointment.status}`}>{appointment.status}</span>
            </div>
          ))}
        </div>
      ) : <div className="dashboard-empty">{dateFilter ? "No appointments for this date." : "No appointments to display."}</div>}
    </section>
  );
}
