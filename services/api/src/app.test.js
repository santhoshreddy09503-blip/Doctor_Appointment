"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const supertest_1 = __importDefault(require("supertest"));
const app_1 = require("./app");
const routes_1 = require("./routes");
const store_1 = require("./store");
const app = (0, app_1.createApp)();
const password = "StrongPass123!";
const phone = "+919876543210";
let tokenOne = "";
let tokenTwo = "";
async function signup(name, email, role = "patient") {
    const start = await (0, supertest_1.default)(app).post("/api/auth/signup/start").send({
        name,
        email,
        password,
        phone,
        role,
    });
    (0, expect)(start.status).toBe(202);
    (0, expect)(start.body.expiresInSeconds).toBe(300);
    const response = await (0, supertest_1.default)(app).post("/api/auth/otp/verify").send({
        challengeId: start.body.challengeId,
        otp: "123456",
    });
    (0, expect)(response.status).toBe(201);
    return response.body.token;
}
(0, beforeEach)(async () => {
    let requestNumber = 0;
    vi.stubEnv("AUTHKEY", "test-authkey");
    vi.stubEnv("WIDGET_ID", "test-widget");
    vi.stubEnv("TOKEN_AUTH", "test-token-auth");
    vi.stubGlobal("fetch", vi.fn(async (input, init) => {
        const url = String(input);
        const body = JSON.parse(String(init?.body || "{}"));
        if (url.endsWith("/sendOtp")) {
            if (body.identifier !== "919876543210") {
                return new Response(JSON.stringify({ type: "error", message: "Missing identifier" }), { status: 200 });
            }
            requestNumber += 1;
            return new Response(JSON.stringify({ type: "success", message: `request-${requestNumber}` }), { status: 200 });
        }
        if (url.endsWith("/verifyOtp")) {
            if (!body.widgetId || !body.tokenAuth || body.identifier !== undefined) {
                return new Response(JSON.stringify({ type: "error", message: "Missing identifier" }), { status: 200 });
            }
            return new Response(JSON.stringify(body.otp === "123456"
                ? { type: "success", "access-token": "test-access-token" }
                : { type: "error", message: "Invalid OTP" }), { status: 200 });
        }
        if (url.endsWith("/verifyAccessToken")) {
            return new Response(JSON.stringify({ type: "success", message: "919876543210" }), { status: 200 });
        }
        return new Response("Not found", { status: 404 });
    }));
    (0, routes_1.resetOtpChallenges)();
    (0, store_1.resetStore)();
    tokenOne = await signup("Alex Patient", "alex@example.com");
    tokenTwo = await signup("Sam Patient", "sam@example.com");
});
(0, afterEach)(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});
(0, describe)("health checks", () => {
    (0, it)("returns a healthy response at the API root", async () => {
        await (0, supertest_1.default)(app).get("/").expect(200, { status: "ok" });
    });
});
(0, describe)("authentication and authorization", () => {
    (0, it)("requires phone OTP for every role and blocks cross-role dashboards", async () => {
        const doctorToken = await signup("Dr. James Wilson", "doctor@example.com", "doctor");
        const receptionistToken = await signup("Desk Staff", "reception@example.com", "receptionist");
        const doctorStart = await (0, supertest_1.default)(app).post("/api/auth/login/start").send({
            email: "doctor@example.com",
            password,
            phone,
            role: "doctor",
        }).expect(202);
        const doctorLogin = await (0, supertest_1.default)(app).post("/api/auth/otp/verify").send({
            challengeId: doctorStart.body.challengeId,
            otp: "123456",
        }).expect(200);
        const receptionistStart = await (0, supertest_1.default)(app).post("/api/auth/login/start").send({
            email: "reception@example.com",
            password,
            phone,
            role: "receptionist",
        }).expect(202);
        const receptionistLogin = await (0, supertest_1.default)(app).post("/api/auth/otp/verify").send({
            challengeId: receptionistStart.body.challengeId,
            otp: "123456",
        }).expect(200);
        await (0, supertest_1.default)(app)
            .get("/api/dashboard/receptionist")
            .set("Authorization", `Bearer ${tokenOne}`)
            .expect(403);
        await (0, supertest_1.default)(app)
            .get("/api/dashboard/doctor")
            .set("Authorization", `Bearer ${receptionistToken}`)
            .expect(403);
        await (0, supertest_1.default)(app)
            .get("/api/dashboard/doctor")
            .set("Authorization", `Bearer ${doctorToken}`)
            .expect(200);
        (0, expect)(doctorLogin.body.token).toBeTypeOf("string");
        (0, expect)(receptionistLogin.body.token).toBeTypeOf("string");
    }, 20000);
    (0, it)("rejects incorrect OTPs and expired challenge IDs", async () => {
        const start = await (0, supertest_1.default)(app).post("/api/auth/login/start").send({
            email: "alex@example.com",
            password,
            phone,
            role: "patient",
        }).expect(202);
        await (0, supertest_1.default)(app).post("/api/auth/otp/verify").send({
            challengeId: start.body.challengeId,
            otp: "000000",
        }).expect(400);
        await (0, supertest_1.default)(app).post("/api/auth/otp/verify").send({
            challengeId: "00000000-0000-4000-8000-000000000000",
            otp: "123456",
        }).expect(410);
        const expiring = await (0, supertest_1.default)(app).post("/api/auth/login/start").send({
            email: "alex@example.com",
            password,
            phone,
            role: "patient",
        }).expect(202);
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);
        try {
            await (0, supertest_1.default)(app).post("/api/auth/otp/verify").send({
                challengeId: expiring.body.challengeId,
                otp: "123456",
            }).expect(410);
        }
        finally {
            vi.useRealTimers();
        }
    });
    (0, it)("hashes passwords, signs in, and revokes a session on logout", async () => {
        const challenge = await (0, supertest_1.default)(app).post("/api/auth/login/start").send({
            email: "alex@example.com",
            password,
            phone,
            role: "patient",
        }).expect(202);
        const login = await (0, supertest_1.default)(app).post("/api/auth/otp/verify").send({
            challengeId: challenge.body.challengeId,
            otp: "123456",
        }).expect(200);
        (0, expect)(login.body.user.email).toBe("alex@example.com");
        const rawPassword = [...(await Promise.resolve().then(() => __importStar(require("./store")))).store.users.values()][0].passwordHash;
        (0, expect)(rawPassword).not.toBe(password);
        await (0, supertest_1.default)(app).post("/api/auth/logout").set("Authorization", `Bearer ${login.body.token}`).expect(204);
        await (0, supertest_1.default)(app).get("/api/auth/me").set("Authorization", `Bearer ${login.body.token}`).expect(401);
    });
    (0, it)("rejects invalid credentials and protects appointment routes", async () => {
        await (0, supertest_1.default)(app).post("/api/auth/login/start").send({
            email: "alex@example.com",
            password: "wrongpass",
            phone,
            role: "patient",
        }).expect(401);
        await (0, supertest_1.default)(app).get("/api/appointments").expect(401);
        await (0, supertest_1.default)(app).get("/api/auth/me").set("Authorization", "Bearer invalid").expect(401);
    });
});
(0, describe)("doctor directory", () => {
    (0, it)("lists doctors, filters by specialty, and returns a doctor profile", async () => {
        const allDoctors = await (0, supertest_1.default)(app).get("/api/doctors").expect(200);
        (0, expect)(allDoctors.body.doctors).toHaveLength(6);
        const cardiologists = await (0, supertest_1.default)(app).get("/api/doctors?specialty=Cardiology").expect(200);
        (0, expect)(cardiologists.body.doctors).toHaveLength(1);
        (0, expect)(cardiologists.body.doctors[0].id).toBe("dr-james-wilson");
        const profile = await (0, supertest_1.default)(app).get("/api/doctors/dr-james-wilson").expect(200);
        (0, expect)(profile.body.doctor.name).toBe("Dr. James Wilson");
    });
});
(0, describe)("appointment ownership, validation, and conflicts", () => {
    const futureDate = () => {
        const date = new Date();
        date.setUTCDate(date.getUTCDate() + 2);
        return date.toISOString().slice(0, 10);
    };
    (0, it)("allows only the owner to cancel an appointment", async () => {
        const created = await (0, supertest_1.default)(app)
            .post("/api/appointments")
            .set("Authorization", `Bearer ${tokenOne}`)
            .send({ doctorId: "dr-maya-shah", date: futureDate(), time: "09:00" })
            .expect(201);
        await (0, supertest_1.default)(app)
            .delete(`/api/appointments/${created.body.appointment.id}`)
            .set("Authorization", `Bearer ${tokenTwo}`)
            .expect(404);
        await (0, supertest_1.default)(app)
            .delete(`/api/appointments/${created.body.appointment.id}`)
            .set("Authorization", `Bearer ${tokenOne}`)
            .expect(200);
    });
    (0, it)("validates booking date/time and rejects duplicate bookings", async () => {
        await (0, supertest_1.default)(app)
            .post("/api/appointments")
            .set("Authorization", `Bearer ${tokenOne}`)
            .send({ doctorId: "dr-maya-shah", date: "not-a-date", time: "25:90" })
            .expect(400);
        const booking = { doctorId: "dr-maya-shah", date: futureDate(), time: "09:30" };
        await (0, supertest_1.default)(app).post("/api/appointments").set("Authorization", `Bearer ${tokenOne}`).send(booking).expect(201);
        await (0, supertest_1.default)(app).post("/api/appointments").set("Authorization", `Bearer ${tokenTwo}`).send(booking).expect(409);
        const ownAppointments = await (0, supertest_1.default)(app).get("/api/appointments").set("Authorization", `Bearer ${tokenOne}`);
        const otherAppointments = await (0, supertest_1.default)(app).get("/api/appointments").set("Authorization", `Bearer ${tokenTwo}`);
        (0, expect)(ownAppointments.body.appointments).toHaveLength(1);
        (0, expect)(ownAppointments.body.appointments[0].date).toBe(booking.date);
        (0, expect)(otherAppointments.body.appointments).toHaveLength(0);
    });
    (0, it)("rejects appointment times that have already passed today", () => {
        const now = new Date("2030-04-12T12:00:00.000Z");
        (0, expect)((0, routes_1.appointmentTimeIsFuture)("2030-04-12", "09:00", now)).toBe(false);
        (0, expect)((0, routes_1.appointmentTimeIsFuture)("2030-04-12", "13:00", now)).toBe(true);
        (0, expect)((0, routes_1.appointmentTimeIsFuture)("2030-04-13", "09:00", now)).toBe(true);
    });
});
