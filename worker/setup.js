// The fingerprint of the one-time setup code that creates the admin account. The code itself is not in this project.
// Lost the admin password? Use “Forgot password?” (docs/LOGIN-AND-CODES.md). Without a code of any kind, add a Cloudflare secret named SETUP_CODE (16 characters or more):
// /admin then asks for that code once and sets up the admin again. The shops stay.
export const SETUP = 'b74b140fbef09d089dfc859a87ec6f4e291adf6250c563b05a044d2fc34ac0cb';
