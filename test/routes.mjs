// The list of routes, for the wall tests and the closed-house test. A new route needs a line here.
// A real 1 by 1 PNG.
export const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
// Two made-up JPGs, 8 by 6: a plain one, and one with a made-up place, camera, notes and a tail in it.
export const JPG = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAGAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCSiiiuExP/2Q==";
export const DIRTY = "/9j/4AAQSkZJRgABAQAAAQABAAD/4QDCRXhpZgAATU0AKgAAAAgAAwEPAAIAAAANAAAAMgEyAAIAAAAUAAAAQIglAAQAAAABAAAAVAAAAABDQU1FUkEtTUFLRVIAADIwMjY6MTI6MjYgMTA6MDA6MDAAAAQAAQACAAAAAk4AAAAAAgAFAAAAAwAAAIoAAwACAAAAAlcAAAAABAAFAAAAAwAAAKIAAAAAAAAAKAAAAAEAAAAaAAAAAQAAAAAAAAABAAAATwAAAAEAAAA7AAAAAQAAAAAAAAAB/+EAQmh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8APHg6eG1wbWV0YT5TRUNSRVQtUExBQ0U8L3g6eG1wbWV0YT7/4gAuSUNDX1BST0ZJTEUAAQFTRUNSRVQtSUNDU0VDUkVULUlDQ1NFQ1JFVC1JQ0P//gANU0VDUkVULU5PVEX/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wgARCAAGAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAL/xAAVAQEBAAAAAAAAAAAAAAAAAAACA//aAAwDAQACEAMQAAABoQH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAn//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/AX//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/AX//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/An//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IX//2gAMAwEAAgADAAAAEAP/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/EH//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/EH//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/EH//2VNFQ1JFVC1UQUlM";
export const soon = new Date(Date.now() + 3 * 86400000).toISOString();
export const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
// [who, method, path under the house, body, other]. who: "all" = everyone who lives or works there, "admin" = only a house admin on app.,
// "my" = only on my. {x} is an id from house A. other: the answer when A's id is used from house B.
export const HOUSE_ROUTES = [
  ["all", "GET", ""], ["admin", "POST", "", { name: "taken over" }], ["admin", "GET", "/download"],
  ["admin", "GET", "/settings"], ["admin", "POST", "/settings", { name: "taken over", phone: "1", contact_shown: true }], ["all", "GET", "/logo"], ["admin", "POST", "/logo", { data: PNG }], ["admin", "DELETE", "/logo"],
  ["admin", "POST", "/setup", { skip: "rooms" }], ["admin", "POST", "/rooms", { name: "x" }], ["admin", "DELETE", "/rooms/{room}", null, 200],
  ["admin", "POST", "/invites", { email: "evil@example.test" }], ["admin", "DELETE", "/invites/{invite}", null, 200],
  ["admin", "POST", "/members/{member}/tags", { tags: ["investor"] }, 404], ["admin", "DELETE", "/members/{member}", null, 404],
  ["admin", "POST", "/staff/{staff}", { role: "admin" }, 404], ["admin", "DELETE", "/staff/{gone}", null, 404],
  ["my", "POST", "/leave", {}],
  ["all", "GET", "/notes"], ["all", "POST", "/notes/{note}/seen", {}, 200],
  ["all", "GET", "/posts"], ["all", "POST", "/posts", { body: "x" }], ["all", "GET", "/posts/{post}", null, 404], ["owner", "DELETE", "/posts/{post}", null, 404],
  ["all", "POST", "/posts/{post}/replies", { body: "x" }, 404], ["admin", "POST", "/posts/{post}/pin", { pinned: true }, 404], ["owner", "POST", "/posts/{post}/investors", { shared: true }, 404],
  ["owner", "DELETE", "/replies/{reply}", null, 404],
  ["all", "GET", "/tasks"], ["all", "POST", "/tasks", { title: "x" }], ["owner", "POST", "/tasks/{task}", { title: "x" }, 404], ["owner", "DELETE", "/tasks/{task}", null, 404],
  ["all", "POST", "/tasks/{task}/take", {}, 404], ["all", "POST", "/tasks/{task}/done", {}, 404],
  ["all", "GET", "/bookings"], ["admin", "POST", "/bookables", { name: "x" }], ["admin", "DELETE", "/bookables/{thing}", null, 200],
  ["all", "POST", "/bookings", { bookable_id: "{thing}", start: day(8), end: day(9) }, 404], ["owner", "POST", "/bookings/{booking}", { start: day(6), end: day(7) }, 404], ["owner", "DELETE", "/bookings/{booking}?reason=x", null, 404],
  ["all", "GET", "/decisions"], ["all", "POST", "/decisions", { title: "x", body: "x", closes_at: soon }], ["owner", "POST", "/decisions/{decision}", { title: "x", body: "x", closes_at: soon }, 404],
  ["lives", "POST", "/decisions/{decision}/vote", { choice: "yes", edits: 0 }, 404], ["owner", "POST", "/decisions/{decision}/withdraw", {}, 404],
  ["all", "GET", "/away"], ["lives", "POST", "/away", { first_day: day(1), last_day: day(2) }], ["lives", "POST", "/away/{away}", { first_day: day(1), last_day: day(2) }, 404], ["lives", "DELETE", "/away/{away}", null, 404],
  ["lives", "POST", "/offers", { periods: [{ first_night: day(40), leaves_on: day(42) }], ask_first: false }], ["lives", "POST", "/stays/{ask}/answer", { yes: true }, 404],
  ["lives", "POST", "/stays/own", { away_id: "{offer}", first_night: day(23), leaves_on: day(24), friend: "x" }, 409], ["mate", "POST", "/stays/ask", { away_id: "{offer}", first_night: day(23), leaves_on: day(24), friend: "x", about: "y" }, 409], ["admin", "GET", "/stays"], ["admin", "GET", `/stays/free?from=${day(8)}&to=${day(9)}`], ["admin", "POST", "/stays", { room: "{thing}", first_night: day(8), leaves_on: day(9), friend: "x" }], ["admin", "POST", "/stays/{link}/stop", {}, 404], ["admin", "POST", "/stays/{booked}/cancel", {}, 404],
  ["all", "GET", "/pay"], ["all", "POST", "/pay", { app: "venmo", name: "@x-sample" }], ["admin", "POST", "/pay/price", { bookable_id: "{thing}", price: null }, 404], ["admin", "POST", "/stays/{booked}/paid", { paid: true }, 404],
  ["all", "GET", "/shopping"], ["all", "POST", "/shopping", { name: "x" }], ["all", "POST", "/shopping/{item}/got", {}, 404], ["owner", "DELETE", "/shopping/{item}", null, 404],
  ["all", "POST", "/shopping/basics", { name: "x" }], ["all", "POST", "/shopping/basics/{basic}/need", {}, 404], ["owner", "DELETE", "/shopping/basics/{basic}", null, 404],
  ["all", "GET", "/news"], ["all", "GET", "/news/{story}", null, 404], ["all", "GET", "/news/{story}/photo", null, 404], ["all", "POST", "/news", { headline: "x", body: "x", name: "x", photo: JPG }], ["owner", "POST", "/news/{story}", { headline: "x", body: "x", name: "x" }, 404],
  ["owner", "DELETE", "/news/{story}/photo", null, 404], ["owner", "DELETE", "/news/{story}", null, 404], ["admin", "POST", "/news/page", { on: true }],
]; // "owner": the person who made it, or an admin. In this world the admin made everything. "lives": only a resident; staff can't.
export const OTHER_ROUTES = [["GET", "/api/status"], ["POST", "/api/signin/start"], ["POST", "/api/signin/code"], ["POST", "/api/signin/keepswatch"], ["POST", "/api/signin/state"], ["POST", "/api/signout"], ["GET", "/api/me"], ["POST", "/api/me"], ["POST", "/api/invites/{invite}/accept"]];
