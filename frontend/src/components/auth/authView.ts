export type AuthView = "signin" | "create" | "forgot";

// Which view of the login page the address asks for: /login (sign in), /login?view=create, /login?view=forgot.
export function viewFromSearch(params: URLSearchParams): AuthView {
  const asked = params.get("view");

  return asked === "create" || asked === "forgot" ? asked : "signin";
}

// The query to go to a view, keeping the rest of it (where the person was going: "next"). The view lives in the
// address so the browser's Back button returns to the previous view and a reload stays where it was.
export function searchForView(params: URLSearchParams, view: AuthView): URLSearchParams {
  const next = new URLSearchParams(params);

  next.delete("reset");

  if (view === "signin") {
    next.delete("view");
  } else {
    next.set("view", view);
  }

  return next;
}
