"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.router = void 0;
exports.resetOtpChallenges = resetOtpChallenges;
exports.appointmentTimeIsFuture = appointmentTimeIsFuture;
const node_crypto_1 = require("node:crypto");
const express_1 = require("express");
const zod_1 = require("zod");
const auth_1 = require("./auth");
const msg91_1 = require("./msg91");
const models_1 = require("./models");
const store_1 = require("./store");
exports.router = (0, express_1.Router)();
function isDuplicateKeyError(error) {
    return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}
function asyncRoute(handler) {
    return (req, res, next) => {
        void handler(req, res).catch(next);
    };
}
async function withAppointmentDetails(appointment, doctor) {
    const patient = await (0, store_1.findUser)(appointment.userId);
    return {
        ...appointment,
        doctor,
        patientName: patient?.name || "Unknown patient",
    };
}
const signupSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2).max(80),
    email: zod_1.z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
    password: zod_1.z.string().min(8).max(72),
    phone: zod_1.z.string().trim().min(8).max(20),
    role: zod_1.z.enum(["patient", "doctor", "receptionist"]).optional().default("patient"),
});
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
    password: zod_1.z.string().min(1).max(72),
    phone: zod_1.z.string().trim().min(8).max(20),
    role: zod_1.z.enum(["patient", "doctor", "receptionist"]).optional(),
});
const verifyOtpSchema = zod_1.z.object({
    challengeId: zod_1.z.string().uuid(),
    otp: zod_1.z.string().regex(/^\d{4,8}$/),
});
const msg91TestSendSchema = zod_1.z.object({
    phone: zod_1.z.string().trim().min(8).max(20),
});
const resendOtpSchema = zod_1.z.object({
    challengeId: zod_1.z.string().uuid(),
});
const bookingSchema = zod_1.z.object({
    doctorId: zod_1.z.string().min(1),
    date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: zod_1.z.string().regex(/^\d{2}:\d{2}$/),
});
const availabilitySchema = zod_1.z.object({
    date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: zod_1.z.enum(["available", "leave"]),
    breaks: zod_1.z.array(zod_1.z.object({
        start: zod_1.z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|30)$/),
        end: zod_1.z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|30)$/),
    })).max(8).default([]),
});
function validationMessage(error) {
    return error.issues[0]?.message || "Please check the information and try again.";
}
const otpLifetimeMs = 5 * 60 * 1000;
const otpMaxAttempts = 5;
const otpChallenges = new Map();
const msg91TestChallenges = new Map();
let lastMsg91TestSendAt = 0;
function resetOtpChallenges() {
    otpChallenges.clear();
}
function normalizePhone(phone) {
    const digits = phone.replace(/\D/g, "");
    const international = digits.length === 10 ? `91${digits}` : digits;
    if (!/^[1-9]\d{7,14}$/.test(international)) {
        throw new Error("Enter a valid phone number with country code.");
    }
    return international;
}
function maskedPhone(phone) {
    return `${"*".repeat(Math.max(0, phone.length - 4))}${phone.slice(-4)}`;
}
function isLocalOrigin(origin) {
    if (!origin)
        return false;
    try {
        const hostname = new URL(origin).hostname;
        return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
    }
    catch {
        return false;
    }
}
function msg91TestModeAllowed(req, res) {
    const remoteAddress = req.socket.remoteAddress;
    const isLoopback = remoteAddress === "127.0.0.1" ||
        remoteAddress === "::1" ||
        remoteAddress === "::ffff:127.0.0.1";
    if (process.env.NODE_ENV === "production" ||
        process.env.MSG91_TEST_MODE !== "true" ||
        !isLoopback ||
        !isLocalOrigin(req.get("origin"))) {
        res.status(404).json({ error: "MSG91 sample testing is disabled. Enable MSG91_TEST_MODE in the API .env for local testing." });
        return false;
    }
    return true;
}
function msg91TestErrorMessage(error) {
    if (error instanceof msg91_1.Msg91Error) {
        const code = error.code ? ` (code ${String(error.code).slice(0, 40)})` : "";
        const providerMessage = error.providerMessage ? `: ${error.providerMessage}` : "";
        return `MSG91 request failed${code}${providerMessage}.`;
    }
    return "Could not complete the MSG91 test. Please try again.";
}
async function requestOtp(phone, res) {
    try {
        return await (0, msg91_1.sendMsg91Otp)(phone);
    }
    catch (error) {
        if (error instanceof msg91_1.Msg91Error) {
            console.error("[MSG91] OTP send failed:", error.message, error.providerMessage || "");
            const providerMessage = error.providerMessage?.toLowerCase() || "";
            const message = providerMessage.includes("mobile requests are not allowed")
                ? "This MSG91 widget does not allow mobile OTP requests. The API now uses the standard sendOtp endpoint; if this persists, restart the API and check the widget configuration."
                : String(error.code) === "408"
                    ? `MSG91 rejected this request with code 408${providerMessage === "ipblocked" ? " (IPBlocked)" : ""}. Check the widget's IP/security restrictions; if they are off, contact MSG91 support.`
                    : "Could not send an OTP right now. Please try again.";
            res.status(502).json({ error: message });
            return undefined;
        }
        throw error;
    }
}
async function verifyOtpChallenge(challenge, otp, res) {
    let accessToken;
    try {
        accessToken = await (0, msg91_1.verifyMsg91Otp)(challenge.reqId, otp);
    }
    catch (error) {
        if (error instanceof msg91_1.Msg91OtpRejectedError) {
            challenge.attempts += 1;
            if (challenge.attempts >= otpMaxAttempts)
                otpChallenges.delete(challenge.id);
            res.status(400).json({
                error: challenge.attempts >= otpMaxAttempts
                    ? "Too many incorrect codes. Request a new OTP."
                    : "The OTP is incorrect or has expired.",
            });
            return false;
        }
        if (error instanceof msg91_1.Msg91Error) {
            res.status(502).json({ error: "Could not verify the OTP right now. Please try again." });
            return false;
        }
        throw error;
    }
    let verifiedIdentifier;
    try {
        const rawIdentifier = await (0, msg91_1.verifyMsg91AccessToken)(accessToken);
        try {
            verifiedIdentifier = normalizePhone(rawIdentifier);
        }
        catch {
            res.status(502).json({ error: "MSG91 returned an invalid verified phone number." });
            return false;
        }
    }
    catch (error) {
        if (error instanceof msg91_1.Msg91Error) {
            res.status(502).json({ error: "Could not verify the OTP right now. Please try again." });
            return false;
        }
        throw error;
    }
    if (verifiedIdentifier !== challenge.phone) {
        otpChallenges.delete(challenge.id);
        res.status(400).json({ error: "The verified phone number does not match this account." });
        return false;
    }
    return true;
}
exports.router.get("/health", (_req, res) => res.json({ status: "ok" }));
exports.router.post("/dev/msg91/send", asyncRoute(async (req, res) => {
    if (!msg91TestModeAllowed(req, res))
        return;
    const parsed = msg91TestSendSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: validationMessage(parsed.error) });
    let phone;
    try {
        phone = normalizePhone(parsed.data.phone);
    }
    catch (error) {
        return res.status(400).json({ error: error instanceof Error ? error.message : "Enter a valid phone number." });
    }
    const now = Date.now();
    if (now - lastMsg91TestSendAt < 60_000) {
        return res.status(429).json({ error: "Wait one minute before requesting another test OTP." });
    }
    lastMsg91TestSendAt = now;
    for (const [id, challenge] of msg91TestChallenges) {
        if (challenge.expiresAt <= now)
            msg91TestChallenges.delete(id);
    }
    try {
        const reqId = await (0, msg91_1.sendMsg91Otp)(phone);
        const challengeId = (0, node_crypto_1.randomUUID)();
        msg91TestChallenges.clear();
        msg91TestChallenges.set(challengeId, {
            phone,
            reqId,
            expiresAt: now + otpLifetimeMs,
            attempts: 0,
        });
        return res.status(202).json({
            challengeId,
            maskedPhone: maskedPhone(phone),
            expiresInSeconds: otpLifetimeMs / 1000,
        });
    }
    catch (error) {
        if (error instanceof msg91_1.Msg91Error) {
            console.error("[MSG91 sample] OTP send failed:", error.message, error.providerMessage || "");
            return res.status(502).json({ error: msg91TestErrorMessage(error) });
        }
        throw error;
    }
}));
exports.router.post("/dev/msg91/verify", asyncRoute(async (req, res) => {
    if (!msg91TestModeAllowed(req, res))
        return;
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: validationMessage(parsed.error) });
    const challenge = msg91TestChallenges.get(parsed.data.challengeId);
    if (!challenge || challenge.expiresAt <= Date.now()) {
        msg91TestChallenges.delete(parsed.data.challengeId);
        return res.status(410).json({ error: "This test OTP expired. Request a new code." });
    }
    challenge.attempts += 1;
    if (challenge.attempts > otpMaxAttempts) {
        msg91TestChallenges.delete(parsed.data.challengeId);
        return res.status(410).json({ error: "Too many verification attempts. Request a new test OTP." });
    }
    try {
        const accessToken = await (0, msg91_1.verifyMsg91Otp)(challenge.reqId, parsed.data.otp);
        const verifiedIdentifier = normalizePhone(await (0, msg91_1.verifyMsg91AccessToken)(accessToken));
        if (verifiedIdentifier !== challenge.phone) {
            msg91TestChallenges.delete(parsed.data.challengeId);
            return res.status(502).json({ error: "MSG91 verified a different phone number than the one tested." });
        }
        msg91TestChallenges.delete(parsed.data.challengeId);
        return res.json({ verified: true, maskedPhone: maskedPhone(verifiedIdentifier) });
    }
    catch (error) {
        if (error instanceof msg91_1.Msg91OtpRejectedError) {
            if (challenge.attempts >= otpMaxAttempts)
                msg91TestChallenges.delete(parsed.data.challengeId);
            return res.status(400).json({
                error: challenge.attempts >= otpMaxAttempts
                    ? "Too many incorrect codes. Request a new test OTP."
                    : "The OTP is incorrect or has expired.",
            });
        }
        if (error instanceof msg91_1.Msg91Error) {
            console.error("[MSG91 sample] OTP verification failed:", error.message, error.providerMessage || "");
            return res.status(502).json({ error: msg91TestErrorMessage(error) });
        }
        if (error instanceof Error && error.message === "Enter a valid phone number with country code.") {
            msg91TestChallenges.delete(parsed.data.challengeId);
            return res.status(502).json({ error: "MSG91 returned an invalid verified phone number." });
        }
        throw error;
    }
}));
exports.router.post("/auth/signup/start", asyncRoute(async (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: validationMessage(parsed.error) });
    if (await (0, store_1.findUserByEmail)(parsed.data.email)) {
        return res.status(409).json({ error: "An account with this email already exists." });
    }
    let phone;
    try {
        phone = normalizePhone(parsed.data.phone);
    }
    catch (error) {
        return res.status(400).json({ error: error instanceof Error ? error.message : "Enter a valid phone number." });
    }
    let doctorId = null;
    if (parsed.data.role === "doctor") {
        const doctor = await (0, store_1.findDoctorByName)(parsed.data.name);
        if (!doctor) {
            return res.status(400).json({ error: "For doctor signup, enter your name as it appears in the doctor directory." });
        }
        if (await (0, store_1.findUserByDoctorId)(doctor.id)) {
            return res.status(409).json({ error: "This doctor profile already has an account." });
        }
        doctorId = doctor.id;
    }
    const user = {
        id: (0, node_crypto_1.randomUUID)(),
        name: parsed.data.name,
        email: parsed.data.email,
        phone,
        doctorId,
        passwordHash: await (0, auth_1.hashPassword)(parsed.data.password),
        role: parsed.data.role,
        status: "approved",
    };
    const reqId = await requestOtp(phone, res);
    if (!reqId)
        return;
    const id = (0, node_crypto_1.randomUUID)();
    otpChallenges.set(id, {
        id,
        kind: "signup",
        reqId,
        phone,
        expiresAt: Date.now() + otpLifetimeMs,
        attempts: 0,
        user,
    });
    return res.status(202).json({ challengeId: id, maskedPhone: maskedPhone(phone), expiresInSeconds: otpLifetimeMs / 1000 });
}));
exports.router.post("/auth/login/start", asyncRoute(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: validationMessage(parsed.error) });
    const user = await (0, store_1.findUserByEmail)(parsed.data.email);
    if (!user || !(await (0, auth_1.verifyPassword)(parsed.data.password, user.passwordHash))) {
        return res.status(401).json({ error: "Email or password is incorrect." });
    }
    if (parsed.data.role && parsed.data.role !== user.role) {
        return res.status(403).json({ error: `This account is registered as ${user.role}, not ${parsed.data.role}.` });
    }
    if (user.role === "doctor") {
        const doctor = await (0, store_1.findDoctorByName)(user.name);
        if (!doctor) {
            return res.status(403).json({ error: "This doctor account is not linked to a doctor profile." });
        }
        const linkedUser = await (0, store_1.findUserByDoctorId)(doctor.id);
        if (linkedUser && linkedUser.id !== user.id) {
            return res.status(409).json({ error: "This doctor profile is linked to another account." });
        }
        if (user.doctorId !== doctor.id) {
            try {
                await (0, store_1.updateUserDoctorId)(user.id, doctor.id);
            }
            catch (error) {
                if (isDuplicateKeyError(error)) {
                    return res.status(409).json({ error: "This doctor profile is linked to another account." });
                }
                throw error;
            }
            user.doctorId = doctor.id;
        }
    }
    let submittedPhone;
    try {
        submittedPhone = normalizePhone(parsed.data.phone);
    }
    catch (error) {
        return res.status(400).json({ error: error instanceof Error ? error.message : "Enter a valid phone number." });
    }
    const phone = user.phone ? normalizePhone(user.phone) : submittedPhone;
    if (user.phone && submittedPhone !== phone) {
        return res.status(400).json({ error: "Enter the phone number registered to this account." });
    }
    const reqId = await requestOtp(phone, res);
    if (!reqId)
        return;
    const id = (0, node_crypto_1.randomUUID)();
    otpChallenges.set(id, {
        id,
        kind: "login",
        reqId,
        phone,
        expiresAt: Date.now() + otpLifetimeMs,
        attempts: 0,
        userId: user.id,
    });
    return res.status(202).json({ challengeId: id, maskedPhone: maskedPhone(phone), expiresInSeconds: otpLifetimeMs / 1000 });
}));
exports.router.post("/auth/otp/resend", asyncRoute(async (req, res) => {
    const parsed = resendOtpSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: validationMessage(parsed.error) });
    const challenge = otpChallenges.get(parsed.data.challengeId);
    if (!challenge || challenge.expiresAt <= Date.now()) {
        otpChallenges.delete(parsed.data.challengeId);
        return res.status(410).json({ error: "This OTP request expired. Start again." });
    }
    const reqId = await requestOtp(challenge.phone, res);
    if (!reqId)
        return;
    challenge.reqId = reqId;
    challenge.expiresAt = Date.now() + otpLifetimeMs;
    challenge.attempts = 0;
    return res.json({ challengeId: challenge.id, maskedPhone: maskedPhone(challenge.phone), expiresInSeconds: otpLifetimeMs / 1000 });
}));
exports.router.post("/auth/otp/verify", asyncRoute(async (req, res) => {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: validationMessage(parsed.error) });
    const challenge = otpChallenges.get(parsed.data.challengeId);
    if (!challenge || challenge.expiresAt <= Date.now()) {
        otpChallenges.delete(parsed.data.challengeId);
        return res.status(410).json({ error: "This OTP expired. Request a new code." });
    }
    if (!(await verifyOtpChallenge(challenge, parsed.data.otp, res)))
        return;
    otpChallenges.delete(challenge.id);
    if (challenge.kind === "signup") {
        try {
            await (0, store_1.createUser)(challenge.user);
        }
        catch (error) {
            if (isDuplicateKeyError(error)) {
                if (error.keyPattern?.doctorId) {
                    return res.status(409).json({ error: "This doctor profile already has an account." });
                }
                return res.status(409).json({ error: "An account with this email already exists." });
            }
            throw error;
        }
        const token = (0, auth_1.createToken)(challenge.user);
        return res.status(201).json({
            token,
            user: {
                id: challenge.user.id,
                name: challenge.user.name,
                email: challenge.user.email,
                role: challenge.user.role,
                status: challenge.user.status,
            },
        });
    }
    const user = await (0, store_1.findUser)(challenge.userId);
    if (!user)
        return res.status(401).json({ error: "This account no longer exists." });
    if (!user.phone) {
        await (0, store_1.updateUserPhone)(user.id, challenge.phone);
        user.phone = challenge.phone;
    }
    const token = (0, auth_1.createToken)(user);
    return res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role, status: user.status } });
}));
exports.router.post("/auth/logout", auth_1.requireAuth, (req, res) => {
    if (req.authToken)
        store_1.store.activeTokens.delete(req.authToken);
    return res.status(204).end();
});
exports.router.get("/auth/me", auth_1.requireAuth, (req, res) => res.json({ user: req.user }));
exports.router.get("/doctors", asyncRoute(async (req, res) => {
    const specialty = typeof req.query.specialty === "string" ? req.query.specialty : "";
    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    if (specialty && !models_1.specialties.includes(specialty)) {
        return res.status(400).json({ error: "Choose a listed specialty." });
    }
    const results = (await (0, store_1.listDoctors)()).filter((doctor) => {
        const matchesSpecialty = !specialty || doctor.specialty === specialty;
        const matchesSearch = !search ||
            `${doctor.name} ${doctor.specialty} ${doctor.qualifications}`.toLowerCase().includes(search);
        return matchesSpecialty && matchesSearch;
    });
    return res.json({ doctors: results });
}));
exports.router.get("/doctors/:id", asyncRoute(async (req, res) => {
    const doctor = await (0, store_1.findDoctor)(req.params.id);
    return doctor ? res.json({ doctor }) : res.status(404).json({ error: "Doctor not found." });
}));
const availableTimes = ["09:00", "09:30", "10:00", "10:30", "11:00", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30"];
function validFutureDate(date) {
    const parsed = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date)
        return false;
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    return parsed >= today && parsed <= new Date(today.getTime() + 60 * 86400000);
}
function appointmentTimeIsFuture(date, time, now = new Date()) {
    const appointmentTime = new Date(`${date}T${time}:00.000Z`);
    return !Number.isNaN(appointmentTime.getTime()) && appointmentTime.getTime() > now.getTime();
}
function timeInMinutes(value) {
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
}
function isDuringBreak(time, breaks) {
    const slotStart = timeInMinutes(time);
    const slotEnd = slotStart + 30;
    return breaks.some((breakTime) => slotStart < timeInMinutes(breakTime.end) &&
        slotEnd > timeInMinutes(breakTime.start));
}
function validBreaks(breaks) {
    const ordered = [...breaks].sort((a, b) => a.start.localeCompare(b.start));
    let previousEnd = 9 * 60;
    for (const breakTime of ordered) {
        const start = timeInMinutes(breakTime.start);
        const end = timeInMinutes(breakTime.end);
        if (start < 9 * 60 || end > 16 * 60 || start >= end || start < previousEnd)
            return false;
        previousEnd = end;
    }
    return true;
}
function availableSlotsFor(doctorId, date, availability, appointments) {
    if (availability.status === "leave")
        return [];
    const booked = new Set(appointments
        .filter((appointment) => appointment.doctorId === doctorId &&
        appointment.date === date &&
        appointment.status === "confirmed")
        .map((appointment) => appointment.time));
    return availableTimes.filter((time) => !booked.has(time) &&
        !isDuringBreak(time, availability.breaks) &&
        appointmentTimeIsFuture(date, time));
}
exports.router.get("/doctors/:id/slots", asyncRoute(async (req, res) => {
    if (!(await (0, store_1.findDoctor)(req.params.id)))
        return res.status(404).json({ error: "Doctor not found." });
    const date = typeof req.query.date === "string" ? req.query.date : "";
    if (!validFutureDate(date)) {
        return res.status(400).json({ error: "Choose a valid date from today through the next 60 days." });
    }
    const [availability, appointments] = await Promise.all([
        (0, store_1.findDoctorAvailability)(req.params.id, date),
        (0, store_1.listAppointments)(),
    ]);
    return res.json({
        date,
        status: availability.status,
        breaks: availability.breaks,
        slots: availableSlotsFor(req.params.id, date, availability, appointments),
    });
}));
exports.router.get("/appointments", auth_1.requireAuth, (0, auth_1.requireRole)("patient"), asyncRoute(async (req, res) => {
    const doctors = new Map((await (0, store_1.listDoctors)()).map((doctor) => [doctor.id, doctor]));
    const appointments = await Promise.all((await (0, store_1.listAppointments)())
        .filter((appointment) => appointment.userId === req.user?.id)
        .map((appointment) => withAppointmentDetails(appointment, doctors.get(appointment.doctorId))));
    appointments.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    return res.json({ appointments });
}));
exports.router.post("/appointments", auth_1.requireAuth, (0, auth_1.requireRole)("patient"), asyncRoute(async (req, res) => {
    const parsed = bookingSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: validationMessage(parsed.error) });
    const { doctorId, date, time } = parsed.data;
    const doctor = await (0, store_1.findDoctor)(doctorId);
    if (!doctor)
        return res.status(404).json({ error: "Doctor not found." });
    if (!validFutureDate(date))
        return res.status(400).json({ error: "Choose a valid date from today through the next 60 days." });
    if (!availableTimes.includes(time))
        return res.status(400).json({ error: "Choose one of the available appointment times." });
    if (!appointmentTimeIsFuture(date, time))
        return res.status(400).json({ error: "Choose an appointment time that has not passed." });
    const availability = await (0, store_1.findDoctorAvailability)(doctorId, date);
    if (availability.status === "leave") {
        return res.status(409).json({ error: "This doctor is on leave for the selected date." });
    }
    if (isDuringBreak(time, availability.breaks)) {
        return res.status(409).json({ error: "This appointment time falls during the doctor's break." });
    }
    const collision = (await (0, store_1.listAppointments)()).some((appointment) => appointment.doctorId === doctorId &&
        appointment.date === date &&
        appointment.time === time &&
        appointment.status === "confirmed");
    if (collision)
        return res.status(409).json({ error: "That time was just booked. Please choose another slot." });
    const appointment = {
        id: (0, node_crypto_1.randomUUID)(),
        userId: req.user.id,
        doctorId,
        date,
        time,
        status: "confirmed",
        createdAt: new Date().toISOString(),
    };
    try {
        await (0, store_1.createAppointment)(appointment);
    }
    catch (error) {
        if (isDuplicateKeyError(error)) {
            return res.status(409).json({ error: "That time was just booked. Please choose another slot." });
        }
        throw error;
    }
    return res.status(201).json({ appointment: await withAppointmentDetails(appointment, doctor) });
}));
exports.router.delete("/appointments/:id", auth_1.requireAuth, (0, auth_1.requireRole)("patient"), asyncRoute(async (req, res) => {
    const appointment = await (0, store_1.findAppointment)(String(req.params.id));
    if (!appointment || appointment.userId !== req.user?.id) {
        return res.status(404).json({ error: "Appointment not found." });
    }
    if (appointment.status === "cancelled")
        return res.status(409).json({ error: "This appointment is already cancelled." });
    const cancelled = { ...appointment, status: "cancelled" };
    if (!(await (0, store_1.updateAppointment)(cancelled))) {
        return res.status(409).json({ error: "This appointment is already cancelled." });
    }
    return res.json({ appointment: cancelled });
}));
exports.router.get("/dashboard/doctor/availability", auth_1.requireAuth, (0, auth_1.requireRole)("doctor"), asyncRoute(async (req, res) => {
    const doctorId = req.user?.doctorId;
    if (!doctorId || !(await (0, store_1.findDoctor)(doctorId))) {
        return res.status(403).json({ error: "This doctor account is not linked to a doctor profile." });
    }
    const date = typeof req.query.date === "string" ? req.query.date : "";
    if (!validFutureDate(date)) {
        return res.status(400).json({ error: "Choose a valid date from today through the next 60 days." });
    }
    const availability = await (0, store_1.findDoctorAvailability)(doctorId, date);
    return res.json({ availability });
}));
exports.router.post("/dashboard/doctor/availability", auth_1.requireAuth, (0, auth_1.requireRole)("doctor"), asyncRoute(async (req, res) => {
    const doctorId = req.user?.doctorId;
    if (!doctorId || !(await (0, store_1.findDoctor)(doctorId))) {
        return res.status(403).json({ error: "This doctor account is not linked to a doctor profile." });
    }
    const parsed = availabilitySchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: validationMessage(parsed.error) });
    const { date, status, breaks } = parsed.data;
    if (!validFutureDate(date)) {
        return res.status(400).json({ error: "Choose a valid date from today through the next 60 days." });
    }
    if (status === "leave" && breaks.length) {
        return res.status(400).json({ error: "Remove break times before setting a date to leave." });
    }
    if (!validBreaks(breaks)) {
        return res.status(400).json({ error: "Breaks must be non-overlapping half-hour intervals between 09:00 and 16:00." });
    }
    const appointments = await (0, store_1.listAppointments)();
    const conflicts = appointments.some((appointment) => appointment.doctorId === doctorId &&
        appointment.date === date &&
        appointment.status === "confirmed" &&
        (status === "leave" || isDuringBreak(appointment.time, breaks)));
    if (conflicts) {
        return res.status(409).json({ error: "Cancel or reschedule existing appointments before blocking this date or break." });
    }
    const availability = await (0, store_1.saveDoctorAvailability)({ doctorId, date, status, breaks });
    return res.json({ availability });
}));
exports.router.get("/dashboard/receptionist/availability", auth_1.requireAuth, (0, auth_1.requireRole)("receptionist"), asyncRoute(async (req, res) => {
    const date = typeof req.query.date === "string" ? req.query.date : "";
    if (!validFutureDate(date)) {
        return res.status(400).json({ error: "Choose a valid date from today through the next 60 days." });
    }
    const [doctors, appointments] = await Promise.all([
        (0, store_1.listDoctors)(),
        (0, store_1.listAppointments)(),
    ]);
    const schedules = await Promise.all(doctors.map(async (doctor) => {
        const availability = await (0, store_1.findDoctorAvailability)(doctor.id, date);
        return {
            doctorId: doctor.id,
            name: doctor.name,
            status: availability.status,
            breaks: availability.breaks,
            availableSlots: availableSlotsFor(doctor.id, date, availability, appointments),
        };
    }));
    return res.json({ date, doctors: schedules });
}));
exports.router.get("/dashboard/doctor", auth_1.requireAuth, (0, auth_1.requireRole)("doctor"), asyncRoute(async (_req, res) => {
    const doctorId = _req.user?.doctorId;
    if (!doctorId) {
        return res.status(403).json({ error: "This doctor account is not linked to a doctor profile." });
    }
    const doctor = await (0, store_1.findDoctor)(doctorId);
    if (!doctor) {
        return res.status(403).json({ error: "This doctor account is not linked to a doctor profile." });
    }
    const appointments = await Promise.all((await (0, store_1.listAppointments)())
        .filter((appointment) => appointment.doctorId === doctorId && appointment.status === "confirmed")
        .map((appointment) => withAppointmentDetails(appointment, doctor)));
    appointments.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    return res.json({
        doctor,
        appointments,
        stats: {
            today: appointments.filter((appointment) => appointment.date === new Date().toISOString().slice(0, 10)).length,
            upcoming: appointments.length,
        },
    });
}));
exports.router.get("/dashboard/receptionist", auth_1.requireAuth, (0, auth_1.requireRole)("receptionist"), asyncRoute(async (_req, res) => {
    const doctors = new Map((await (0, store_1.listDoctors)()).map((doctor) => [doctor.id, doctor]));
    const appointments = await Promise.all((await (0, store_1.listAppointments)())
        .map((appointment) => withAppointmentDetails(appointment, doctors.get(appointment.doctorId))));
    appointments.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    return res.json({
        appointments,
        stats: {
            confirmed: appointments.filter((appointment) => appointment.status === "confirmed").length,
            cancelled: appointments.filter((appointment) => appointment.status === "cancelled").length,
            total: appointments.length,
        },
    });
}));
