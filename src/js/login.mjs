const response = await fetch("/api/auth/me");
if (response.ok) window.location.replace("/");
