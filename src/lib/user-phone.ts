/** Keep Better Auth `phoneNumber*` fields aligned with app `phone`. */
export function phoneFieldsForUser(phone: string): {
  phone: string;
  phoneNumber: string;
  phoneNumberVerified: boolean;
} {
  return {
    phone,
    phoneNumber: phone,
    phoneNumberVerified: true,
  };
}
