import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { ArrowDown, ArrowRight, ArrowUpRight, CalendarDays, Check, Clock3, HeartPulse, MapPin, Menu, Search, ShieldCheck, Star, Stethoscope, X, } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, session } from "./api";
import BookingDialog from "./BookingDialog.jsx";
const specialties = [
    "General Medicine",
    "Cardiology",
    "Dermatology",
    "Pediatrics",
    "Orthopedics",
];
const specialtyIcons = {
    "General Medicine": "✳",
    Cardiology: "♡",
    Dermatology: "◉",
    Pediatrics: "⌂",
    Orthopedics: "⌁",
};
function futureDate(offset = 1) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
}
function formattedDate(value) {
    return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, {
        weekday: "short", month: "short", day: "numeric",
    });
}
function formatPrice(amount) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
    }).format(amount);
}
function App() {
    const [doctors, setDoctors] = useState([]);
    const [activeSpecialty, setActiveSpecialty] = useState("");
    const [search, setSearch] = useState("");
    const [user, setUser] = useState(null);
    const [appointments, setAppointments] = useState([]);
    const [authOpen, setAuthOpen] = useState(false);
    const [authMode, setAuthMode] = useState("login");
    const [otpChallenge, setOtpChallenge] = useState(null);
    const [bookingDoctor, setBookingDoctor] = useState(null);
    const [confirmedAppointment, setConfirmedAppointment] = useState(null);
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [mobileMenu, setMobileMenu] = useState(false);
    const [loadingDoctors, setLoadingDoctors] = useState(true);
    async function loadDoctors() {
        setLoadingDoctors(true);
        try {
            const result = await api.doctors(activeSpecialty, search);
            setDoctors(result.doctors);
            setError("");
        }
        catch (reason) {
            setError(reason instanceof Error ? reason.message : "Unable to load doctors.");
        }
        finally {
            setLoadingDoctors(false);
        }
    }
    async function loadAppointments() {
        if (!session.getToken()) {
            setAppointments([]);
            return;
        }
        try {
            const result = await api.appointments();
            setAppointments(result.appointments);
        }
        catch (reason) {
            setAppointments([]);
            if (!session.getToken())
                setUser(null);
            setError(reason instanceof Error ? reason.message : "Unable to load appointments.");
        }
    }
    useEffect(() => { void loadDoctors(); }, [activeSpecialty, search]);
    useEffect(() => {
        const token = session.getToken();
        if (!token)
            return;
        void api.me().then((result) => setUser(result.user)).catch((reason) => {
            if (!session.getToken())
                return;
            setError(reason instanceof Error ? reason.message : "Unable to restore your session.");
        });
    }, []);
    useEffect(() => { if (user)
        void loadAppointments(); }, [user]);
    const upcomingAppointments = useMemo(() => appointments.filter((appointment) => appointment.status === "confirmed"), [appointments]);
    async function handleAuth(event) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setError("");
        try {
            if (!otpChallenge) {
                const result = authMode === "signup"
                    ? await api.startSignup(String(data.get("name")), String(data.get("email")), String(data.get("password")), String(data.get("phone")), "patient")
                    : await api.startLogin(String(data.get("email")), String(data.get("password")), String(data.get("phone")), "patient");
                setOtpChallenge(result);
                return;
            }
            const result = await api.verifyOtp(otpChallenge.challengeId, String(data.get("otp")));
            session.setToken(result.token);
            setUser(result.user);
            setAuthOpen(false);
            setOtpChallenge(null);
            setNotice(`Welcome${authMode === "signup" ? " to CareConnect" : " back"}, ${result.user.name.split(" ")[0]}.`);
        }
        catch (reason) {
            setError(reason instanceof Error ? reason.message : "Could not sign in.");
        }
    }
    async function resendAuthOtp() {
        if (!otpChallenge)
            return;
        setError("");
        try {
            setOtpChallenge(await api.resendOtp(otpChallenge.challengeId));
        }
        catch (reason) {
            setError(reason instanceof Error ? reason.message : "Could not resend the OTP.");
        }
    }
    async function logout() {
        try {
            await api.logout();
        }
        catch { /* Local sign-out still clears this browser session. */ }
        session.clear();
        setUser(null);
        setAppointments([]);
        setNotice("You have been signed out.");
    }
    async function cancelAppointment(id) {
        try {
            await api.cancel(id);
            await loadAppointments();
            setNotice("Your appointment has been cancelled.");
        }
        catch (reason) {
            setError(reason instanceof Error ? reason.message : "Could not cancel appointment.");
        }
    }
    return (_jsxs("div", { className: "app-shell", children: [_jsxs("header", { className: "topbar", children: [_jsxs("a", { className: "brand", href: "#", "aria-label": "CareConnect Clinic Portal home", children: [_jsx("span", { className: "brand-mark", children: _jsx(Stethoscope, { size: 21, strokeWidth: 2.2 }) }), _jsxs("span", { className: "brand-copy", children: [_jsx("span", { className: "brand-name", children: "CareConnect" }), _jsx("span", { className: "brand-subtitle", children: "Clinic Portal" })] })] }), _jsx("button", { className: "mobile-menu", "aria-label": "Toggle navigation", onClick: () => setMobileMenu(!mobileMenu), children: mobileMenu ? _jsx(X, { size: 21 }) : _jsx(Menu, { size: 21 }) }), _jsxs("nav", { className: mobileMenu ? "nav-links nav-open" : "nav-links", "aria-label": "Main navigation", children: [_jsx("a", { href: "#doctors", onClick: () => setMobileMenu(false), children: "Find a doctor" }), _jsx("a", { href: "#how-it-works", onClick: () => setMobileMenu(false), children: "How it works" }), _jsx("a", { href: "/role-select", onClick: () => setMobileMenu(false), children: "Staff portal" }), user && _jsx("a", { href: "#appointments", onClick: () => setMobileMenu(false), children: "My appointments" })] }), _jsx("div", { className: "header-actions", children: user ? (_jsxs(_Fragment, { children: [_jsxs("span", { className: "welcome-name", children: ["Hi, ", user.name.split(" ")[0]] }), _jsx("button", { className: "button button-outline button-small", onClick: () => void logout(), children: "Sign out" })] })) : (_jsxs(_Fragment, { children: [_jsx("button", { className: "button button-quiet button-small", onClick: () => { setAuthMode("login"); setAuthOpen(true); }, children: "Log in" }), _jsxs("button", { className: "button button-primary button-small", onClick: () => { setAuthMode("signup"); setAuthOpen(true); }, children: ["Create account ", _jsx(ArrowUpRight, { size: 15 })] })] })) })] }), _jsxs("main", { children: [_jsxs("section", { className: "hero", children: [_jsxs("div", { className: "hero-copy", children: [_jsxs("div", { className: "eyebrow", children: [_jsx("span", { className: "eyebrow-dot" }), " A BETTER WAY TO FIND CARE"] }), _jsxs("h1", { children: ["Good care,", _jsx("br", {}), "made ", _jsx("span", { children: "personal." })] }), _jsx("p", { className: "hero-description", children: "Meet trusted local doctors, explore your options, and book an appointment that fits your life \u2014 all in one place." }), _jsxs("div", { className: "hero-buttons", children: [_jsxs("a", { className: "button button-primary button-large", href: "#doctors", children: ["Book an Appointment ", _jsx(ArrowRight, { size: 17 })] }), _jsxs("a", { className: "text-link", href: "#how-it-works", children: ["How it works ", _jsx(ArrowDown, { size: 15 })] })] }), _jsxs("div", { className: "social-proof", children: [_jsxs("div", { className: "proof-avatars", "aria-hidden": "true", children: [_jsx("span", { children: "JM" }), _jsx("span", { children: "SK" }), _jsx("span", { children: "AL" }), _jsx("span", { children: "+" })] }), _jsxs("div", { children: [_jsx("strong", { children: "Thoughtful care, made simple" }), _jsx("small", { children: "Your next appointment is a few clicks away" })] })] })] }), _jsxs("div", { className: "hero-visual", children: [_jsxs("div", { className: "hero-photo-wrap", children: [_jsx("img", { src: "https://images.unsplash.com/photo-1581056771107-24ca5f033842?auto=format&fit=crop&w=1000&q=90", alt: "Doctor in a white coat welcoming a patient" }), _jsxs("div", { className: "photo-caption", children: [_jsx("span", { className: "caption-icon", children: _jsx(HeartPulse, { size: 17 }) }), _jsxs("span", { children: [_jsx("strong", { children: "Meet your care team" }), _jsx("small", { children: "Qualified professionals, here to help" })] }), _jsx("span", { className: "caption-check", children: _jsx(Check, { size: 15 }) })] })] }), _jsxs("div", { className: "floating-note", children: [_jsx("span", { className: "note-icon", children: _jsx(CalendarDays, { size: 18 }) }), _jsxs("span", { children: [_jsx("strong", { children: "Care on your schedule" }), _jsx("small", { children: "Simple, secure online booking" })] })] }), _jsx("div", { className: "decorative-star star-one", children: "\u2733" }), _jsx("div", { className: "decorative-star star-two", children: "\u2726" })] }), _jsxs("div", { className: "hero-bottom-note", children: [_jsx("span", { children: "01" }), " A calmer way to care ", _jsx("span", { className: "note-line" })] })] }), _jsxs("section", { className: "trust-strip", "aria-label": "CareConnect benefits", children: [_jsxs("div", { children: [_jsx("span", { className: "trust-icon", children: _jsx(ShieldCheck, { size: 20 }) }), _jsxs("span", { children: [_jsx("strong", { children: "Care you can trust" }), _jsx("small", { children: "Qualified, reviewed professionals" })] })] }), _jsxs("div", { children: [_jsx("span", { className: "trust-icon", children: _jsx(Clock3, { size: 20 }) }), _jsxs("span", { children: [_jsx("strong", { children: "On your schedule" }), _jsx("small", { children: "Find a time that works for you" })] })] }), _jsxs("div", { children: [_jsx("span", { className: "trust-icon", children: _jsx(HeartPulse, { size: 20 }) }), _jsxs("span", { children: [_jsx("strong", { children: "Here for your health" }), _jsx("small", { children: "Care that puts you first" })] })] })] }), _jsxs("section", { className: "directory section-wrap", id: "doctors", children: [_jsxs("div", { className: "section-heading", children: [_jsxs("div", { children: [_jsxs("div", { className: "eyebrow", children: [_jsx("span", { className: "eyebrow-dot" }), " FIND YOUR PERSON"] }), _jsxs("h2", { children: ["Meet your care team", _jsx("span", { children: "." })] })] }), _jsx("p", { children: "Good health is a team effort. Meet caring professionals who are here to listen, support, and help you feel your best." })] }), _jsxs("div", { className: "directory-controls", children: [_jsxs("div", { className: "specialty-scroll", "aria-label": "Filter doctors by specialty", children: [_jsx("button", { className: !activeSpecialty ? "specialty-chip selected" : "specialty-chip", onClick: () => setActiveSpecialty(""), children: "All doctors" }), specialties.map((specialty) => (_jsxs("button", { className: activeSpecialty === specialty ? "specialty-chip selected" : "specialty-chip", onClick: () => setActiveSpecialty(activeSpecialty === specialty ? "" : specialty), children: [_jsx("span", { children: specialtyIcons[specialty] }), specialty] }, specialty)))] }), _jsxs("label", { className: "search-field", children: [_jsx(Search, { size: 17 }), _jsx("input", { "aria-label": "Search doctors", placeholder: "Search by name or specialty", value: search, onChange: (event) => setSearch(event.target.value) }), _jsx("kbd", { children: "/" })] })] }), error && _jsx("div", { className: "alert alert-error", role: "alert", children: error }), loadingDoctors ? _jsx("div", { className: "empty-state", children: "Finding your care team\u2026" }) : doctors.length ? (_jsx("div", { className: "doctor-grid", children: doctors.map((doctor) => (_jsx(DoctorCard, { doctor: doctor, onBook: () => {
                                        if (!user) {
                                            setAuthMode("login");
                                            setAuthOpen(true);
                                            return;
                                        }
                                        setBookingDoctor(doctor);
                                    } }, doctor.id))) })) : _jsx("div", { className: "empty-state", children: "No doctors match that search. Try another name or specialty." })] }), _jsx("section", { className: "how-section", id: "how-it-works", children: _jsxs("div", { className: "how-inner", children: [_jsxs("div", { className: "how-intro", children: [_jsxs("div", { className: "eyebrow eyebrow-light", children: [_jsx("span", { className: "eyebrow-dot" }), " SIMPLE BY DESIGN"] }), _jsxs("h2", { children: ["Healthcare that", _jsx("br", {}), "fits ", _jsx("em", { children: "real life." })] }), _jsx("p", { children: "Less time figuring it out, more time feeling good. Your next step is closer than you think." }), _jsxs("a", { href: "#doctors", className: "button button-white", children: ["Let's get started ", _jsx(ArrowRight, { size: 16 })] })] }), _jsxs("div", { className: "steps-list", children: [_jsxs("div", { className: "step-item", children: [_jsx("span", { className: "step-number", children: "01" }), _jsx("span", { className: "step-symbol", children: _jsx(Search, { size: 20 }) }), _jsxs("span", { children: [_jsx("strong", { children: "Find your fit" }), _jsx("small", { children: "Browse caring professionals by specialty and see who feels right." })] })] }), _jsxs("div", { className: "step-item", children: [_jsx("span", { className: "step-number", children: "02" }), _jsx("span", { className: "step-symbol", children: _jsx(CalendarDays, { size: 20 }) }), _jsxs("span", { children: [_jsx("strong", { children: "Choose your time" }), _jsx("small", { children: "Pick an open appointment that works around your day." })] })] }), _jsxs("div", { className: "step-item", children: [_jsx("span", { className: "step-number", children: "03" }), _jsx("span", { className: "step-symbol", children: _jsx(HeartPulse, { size: 20 }) }), _jsxs("span", { children: [_jsx("strong", { children: "Feel taken care of" }), _jsx("small", { children: "Show up knowing you're in good, thoughtful hands." })] })] })] }), _jsxs("div", { className: "how-decoration", children: ["care", _jsx("span", { children: "." })] })] }) }), user && (_jsxs("section", { className: "appointments-section section-wrap", id: "appointments", children: [_jsxs("div", { className: "section-heading appointment-heading", children: [_jsxs("div", { children: [_jsxs("div", { className: "eyebrow", children: [_jsx("span", { className: "eyebrow-dot" }), " YOUR CARE, ALL IN ONE PLACE"] }), _jsxs("h2", { children: ["Upcoming visits", _jsx("span", { children: "." })] })] }), _jsxs("span", { className: "appointment-count", children: [upcomingAppointments.length, " ", upcomingAppointments.length === 1 ? "appointment" : "appointments"] })] }), upcomingAppointments.length ? _jsx("div", { className: "appointment-list", children: upcomingAppointments.map((appointment) => (_jsxs("article", { className: "appointment-card", children: [_jsx("img", { src: appointment.doctor.photo, alt: "" }), _jsxs("div", { className: "appointment-doctor", children: [_jsx("span", { className: "appointment-specialty", children: appointment.doctor.specialty }), _jsx("strong", { children: appointment.doctor.name }), _jsxs("small", { children: [_jsx(MapPin, { size: 13 }), appointment.doctor.location] })] }), _jsxs("div", { className: "appointment-date", children: [_jsx(CalendarDays, { size: 16 }), _jsxs("span", { children: [_jsx("strong", { children: formattedDate(appointment.date) }), _jsx("small", { children: appointment.time })] })] }), _jsx("button", { className: "cancel-button", onClick: () => void cancelAppointment(appointment.id), children: "Cancel" })] }, appointment.id))) }) : _jsx("div", { className: "empty-state appointment-empty", children: "No upcoming visits yet. When you're ready, find a doctor above." })] })), _jsxs("section", { className: "bottom-cta", children: [_jsx("div", { className: "cta-flower", children: "\u2733" }), _jsxs("div", { children: [_jsxs("span", { className: "eyebrow", children: [_jsx("span", { className: "eyebrow-dot" }), " A LITTLE CARE GOES A LONG WAY"] }), _jsx("h2", { children: "Ready to feel more like you?" }), _jsx("p", { children: "Your next chapter in feeling good can start today." })] }), _jsxs("a", { href: "#doctors", className: "button button-primary button-large", children: ["Book an Appointment ", _jsx(ArrowRight, { size: 17 })] })] })] }), _jsxs("footer", { className: "footer", children: [_jsxs("a", { className: "brand", href: "#", "aria-label": "CareConnect Clinic Portal home", children: [_jsx("span", { className: "brand-mark", children: _jsx(Stethoscope, { size: 18, strokeWidth: 2.2 }) }), _jsxs("span", { className: "brand-copy", children: [_jsx("span", { className: "brand-name", children: "CareConnect" }), _jsx("span", { className: "brand-subtitle", children: "Clinic Portal" })] })] }), _jsxs("span", { children: ["Care that feels like care. ", _jsxs("span", { children: ["\u00A9 ", new Date().getFullYear(), " CareConnect Clinic Portal"] })] }), _jsxs("a", { href: "#doctors", children: ["Find your care team ", _jsx(ArrowUpRight, { size: 14 })] })] }), notice && _jsxs("div", { className: "toast", role: "status", children: [_jsx(Check, { size: 17 }), notice, _jsx("button", { "aria-label": "Dismiss message", onClick: () => setNotice(""), children: _jsx(X, { size: 15 }) })] }), authOpen && _jsx(AuthDialog, { mode: authMode, setMode: (mode) => { setAuthMode(mode); setOtpChallenge(null); setError(""); }, challenge: otpChallenge, onResend: () => void resendAuthOtp(), onClose: () => { setAuthOpen(false); setOtpChallenge(null); setError(""); }, onSubmit: handleAuth, error: error }), bookingDoctor && user && _jsx(BookingDialog, { doctor: bookingDoctor, onClose: () => setBookingDoctor(null), onBooked: async (appointment) => {
                    setBookingDoctor(null);
                    await loadAppointments();
                    setConfirmedAppointment(appointment);
                } }), confirmedAppointment && _jsx(ConfirmationDialog, { appointment: confirmedAppointment, onClose: () => setConfirmedAppointment(null), onViewAppointments: () => {
                    setConfirmedAppointment(null);
                    document.getElementById("appointments")?.scrollIntoView({ behavior: "smooth" });
                } })] }));
}
function DoctorCard({ doctor, onBook }) {
    const [detailsOpen, setDetailsOpen] = useState(false);
    return (_jsxs("article", { className: "doctor-card", children: [_jsxs("div", { className: "doctor-image", children: [_jsx("img", { src: doctor.photo, alt: `Portrait of ${doctor.name}`, loading: "lazy" }), _jsxs("span", { className: "doctor-available", children: [_jsx("span", {}), " Taking new patients"] }), _jsx("button", { className: "doctor-detail-toggle", "aria-label": `View ${doctor.name} details`, onClick: () => setDetailsOpen(!detailsOpen), children: detailsOpen ? _jsx(X, { size: 16 }) : _jsx(ArrowUpRight, { size: 17 }) })] }), _jsxs("div", { className: "doctor-card-content", children: [_jsx("div", { className: "doctor-specialty", children: doctor.specialty }), _jsxs("div", { className: "doctor-name-row", children: [_jsx("h3", { children: doctor.name }), _jsxs("span", { className: "rating", children: [_jsx(Star, { size: 13, fill: "currentColor" }), " ", doctor.rating.toFixed(1)] })] }), _jsx("p", { className: "doctor-qualifications", children: doctor.qualifications }), _jsxs("div", { className: "doctor-meta", children: [_jsxs("span", { children: [_jsx(Clock3, { size: 14 }), " ", doctor.experience, " years"] }), _jsxs("span", { children: [_jsx(MapPin, { size: 14 }), " ", doctor.location] })] }), detailsOpen && _jsxs("div", { className: "doctor-bio", children: [_jsx("p", { children: doctor.bio }), _jsxs("span", { children: ["Available ", doctor.availableDays, " \u00B7 ", doctor.reviews, " patient reviews"] })] }), _jsxs("div", { className: "doctor-card-footer", children: [_jsxs("span", { className: "doctor-fee", children: [_jsx("strong", { children: formatPrice(doctor.fee) }), " / visit"] }), _jsxs("button", { className: "book-button", onClick: onBook, children: ["Book visit ", _jsx(ArrowRight, { size: 15 })] })] })] })] }));
}
function AuthDialog({ mode, setMode, challenge, onResend, onClose, onSubmit, error }) {
    return (_jsx("div", { className: "modal-backdrop", onMouseDown: (event) => { if (event.target === event.currentTarget)
            onClose(); }, children: _jsxs("section", { className: "modal auth-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "auth-title", children: [_jsx("button", { className: "modal-close", "aria-label": "Close dialog", onClick: onClose, children: _jsx(X, { size: 19 }) }), _jsx("span", { className: "modal-icon", children: _jsx(HeartPulse, { size: 21 }) }), _jsxs("div", { className: "eyebrow", children: [_jsx("span", { className: "eyebrow-dot" }), " YOUR CARE STARTS HERE"] }), _jsx("h2", { id: "auth-title", children: challenge ? "Verify your phone." : mode === "signup" ? "A little more care." : "Welcome back." }), _jsx("p", { className: "modal-lead", children: challenge
                        ? `Enter the code sent to ${challenge.maskedPhone}. It expires in ${Math.ceil(challenge.expiresInSeconds / 60)} minutes.`
                        : mode === "signup"
                            ? "Create an account to find your doctor and book a visit."
                            : "Sign in to pick up right where you left off." }), _jsxs("form", { className: "form-stack", onSubmit: onSubmit, children: [challenge ? (_jsxs(_Fragment, { children: [_jsxs("label", { children: ["One-time password", _jsx("input", { key: "otp", name: "otp", type: "text", inputMode: "numeric", autoComplete: "one-time-code", pattern: "[0-9]{4,8}", maxLength: 8, required: true })] }), _jsx("button", { className: "otp-resend", type: "button", onClick: onResend, children: "Resend code" })] })) : (_jsxs(_Fragment, { children: [mode === "signup" && _jsxs("label", { children: ["Your name", _jsx("input", { name: "name", autoComplete: "name", placeholder: "Alex Morgan", minLength: 2, maxLength: 80, required: true })] }), _jsxs("label", { children: ["Email address", _jsx("input", { name: "email", type: "email", autoComplete: "email", placeholder: "you@example.com", required: true })] }), _jsxs("label", { children: ["Mobile number", _jsx("input", { name: "phone", type: "tel", autoComplete: "tel", placeholder: "10-digit number or +country code", minLength: 8, maxLength: 20, required: true })] }), _jsxs("label", { children: ["Password", _jsx("input", { name: "password", type: "password", autoComplete: mode === "signup" ? "new-password" : "current-password", placeholder: mode === "signup" ? "At least 8 characters" : "Your password", minLength: mode === "signup" ? 8 : 1, maxLength: 72, required: true })] })] })), error && _jsx("div", { className: "alert alert-error", role: "alert", children: error }), _jsxs("button", { className: "button button-primary button-full", type: "submit", children: [challenge ? mode === "signup" ? "Verify & create account" : "Verify & sign in" : "Send OTP", " ", _jsx(ArrowRight, { size: 16 })] })] }), _jsx("p", { className: "auth-switch", children: challenge ? _jsx("button", { onClick: () => setMode(mode), children: "Start over" }) : _jsxs(_Fragment, { children: [mode === "signup" ? "Already have an account?" : "New to CareConnect?", " ", _jsx("button", { onClick: () => setMode(mode === "signup" ? "login" : "signup"), children: mode === "signup" ? "Sign in" : "Create an account" })] }) })] }) }));
}
function ConfirmationDialog({ appointment, onClose, onViewAppointments }) {
    return (_jsx("div", { className: "modal-backdrop", children: _jsxs("section", { className: "modal confirmation-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "confirmation-title", children: [_jsx("span", { className: "confirmation-icon", "aria-hidden": "true", children: _jsx(Check, { size: 26 }) }), _jsxs("div", { className: "eyebrow", children: [_jsx("span", { className: "eyebrow-dot" }), " BOOKING CONFIRMED"] }), _jsx("h2", { id: "confirmation-title", children: "Your visit is booked." }), _jsx("p", { className: "modal-lead", children: "We look forward to seeing you. Here are your appointment details." }), _jsxs("div", { className: "confirmation-details", children: [_jsx("img", { src: appointment.doctor.photo, alt: "" }), _jsxs("div", { children: [_jsx("strong", { children: appointment.doctor.name }), _jsx("span", { children: appointment.doctor.specialty }), _jsxs("span", { children: [formattedDate(appointment.date), " at ", appointment.time] })] })] }), _jsxs("button", { className: "button button-primary button-full", onClick: onViewAppointments, children: ["View my appointments ", _jsx(ArrowRight, { size: 16 })] }), _jsx("button", { className: "confirmation-close", onClick: onClose, children: "Close" })] }) }));
}
export default App;
