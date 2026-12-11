import { describe, it, expect } from "vitest";
import { generateStaffPassword, isStaffPhoneEmail, staffLoginId, staffPhoneEmail, MIN_STAFF_PASSWORD } from "./staffLogin";

describe("generateStaffPassword", () => {
  it("3 bloques de 4, con minúscula, mayúscula y número, sin caracteres confusos", () => {
    for (let i = 0; i < 200; i++) {
      const pw = generateStaffPassword();
      expect(pw).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
      expect(pw).toMatch(/[a-z]/);
      expect(pw).toMatch(/[A-Z]/);
      expect(pw).toMatch(/[0-9]/);
      expect(pw).not.toMatch(/[01OlI]/);
      expect(pw.length).toBeGreaterThanOrEqual(MIN_STAFF_PASSWORD);
    }
  });
  it("vuelve a sortear si falta algún tipo de carácter", () => {
    let calls = 0;
    const random = (n: number) => {
      calls++;
      // 1.er sorteo: todo índice 0 («aaaa-aaaa-aaaa», sin mayúscula ni número); 2.º: índices variados.
      return calls === 1 ? new Uint32Array(n) : Uint32Array.from({ length: n }, (_, i) => i * 5 + 3);
    };
    const pw = generateStaffPassword(random);
    expect(calls).toBe(2);
    expect(pw).toMatch(/[a-z]/);
    expect(pw).toMatch(/[A-Z]/);
    expect(pw).toMatch(/[0-9]/);
  });
});

describe("staff sin correo", () => {
  it("correo interno y usuario para entrar", () => {
    expect(staffPhoneEmail("+34 653056234")).toBe("34653056234@staff.acrosoftlabs.com");
    expect(staffPhoneEmail("123")).toBeNull();
    expect(isStaffPhoneEmail("34653056234@staff.acrosoftlabs.com")).toBe(true);
    expect(staffLoginId({ email: "34653056234@staff.acrosoftlabs.com", phone: "+34 653056234" })).toEqual({ kind: "phone", value: "+34 653056234" });
    expect(staffLoginId({ email: "ana@x.com", phone: null })).toEqual({ kind: "email", value: "ana@x.com" });
  });
});
