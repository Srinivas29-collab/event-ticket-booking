import datetime as dt, sys
from playwright.sync_api import sync_playwright, expect

OUT = "/home/claude/event-ticket-booking/docs/screenshots"
BASE = "http://127.0.0.1:5173"
def when(days, hour=19):
    d = dt.datetime.now() + dt.timedelta(days=days)
    return d.replace(hour=hour, minute=0, second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M")

errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))

    # Unauthenticated access is redirected to login
    pg.goto(BASE + "/")
    expect(pg).to_have_url(BASE + "/login")
    pg.screenshot(path=f"{OUT}/01-login.png")

    # Admin login + create events through the real UI
    pg.fill("#email", "admin@demo.test"); pg.fill("#password", "demo-admin-password-1")
    pg.click("button:has-text('Sign in')")
    pg.click("a:has-text('Admin')")
    events = [
        ("JAZZ-001", "Jazz Under the Stars", "Riverside Amphitheatre", "Music", when(5), "799", "120"),
        ("TECH-001", "Cloud & DevOps Summit", "Convention Centre Hall A", "Tech", when(12, 10), "2499.50", "3"),
        ("COM-001", "Stand-up Comedy Night", "Laugh Factory", "Comedy", when(8, 20), "499", "60"),
        ("FOOD-001", "Street Food Festival", "City Park", "Food", when(20, 12), "150", "300"),
    ]
    for code, name, venue, cat, when_, price, seats in events:
        pg.click("button:has-text('New event')")
        pg.fill("#e-eventCode", code); pg.fill("#e-name", name); pg.fill("#e-venue", venue)
        pg.fill("#e-category", cat); pg.fill("#e-dateTime", when_)
        pg.fill("#e-ticketPrice", price); pg.fill("#e-seatsAvailable", seats)
        pg.click("button:has-text('Save')")
        expect(pg.get_by_text(name).first).to_be_visible()
    # duplicate code must show an error in the form
    pg.click("button:has-text('New event')")
    for k, v in [("eventCode","jazz-001"),("name","Dup"),("venue","V"),("category","C"),("dateTime",when(3)),("ticketPrice","10"),("seatsAvailable","5")]:
        pg.fill(f"#e-{k}", v)
    pg.click("button:has-text('Save')")
    expect(pg.get_by_role("alert")).to_contain_text("Event code already exists")
    pg.click("button[aria-label='Close']")
    pg.wait_for_timeout(300)
    pg.screenshot(path=f"{OUT}/06-admin-dashboard.png")
    pg.click("button:has-text('Logout')")

    # Register a normal user through the UI
    pg.click("a:has-text('Create an account')")
    pg.fill("#name", "Priya Sharma"); pg.fill("#email", "priya@demo.test"); pg.fill("#password", "Password123!")
    pg.screenshot(path=f"{OUT}/02-register.png")
    pg.click("button:has-text('Register')")
    expect(pg.get_by_role("heading", name="Upcoming events")).to_be_visible()
    expect(pg.get_by_text("Jazz Under the Stars")).to_be_visible()
    assert pg.locator("a:has-text('Admin')").count() == 0, "normal user must not see Admin link"
    pg.wait_for_timeout(500)
    pg.screenshot(path=f"{OUT}/03-dashboard.png")

    # Normal user is redirected away from /admin
    pg.goto(BASE + "/admin"); expect(pg).to_have_url(BASE + "/")

    # Search filter by category
    pg.fill("#f-cat", "music"); pg.click("button:has-text('Search')")
    expect(pg.get_by_text("Cloud & DevOps Summit")).to_have_count(0)
    expect(pg.get_by_text("Jazz Under the Stars")).to_be_visible()
    pg.screenshot(path=f"{OUT}/04-search.png")
    pg.click("button:has-text('Reset')")
    expect(pg.get_by_text("Cloud & DevOps Summit")).to_be_visible()

    # Book 2 tickets for Jazz (total = 2 x 799 = 1,598)
    card = pg.locator("article", has_text="Jazz Under the Stars")
    card.get_by_role("button", name="Book").click()
    pg.fill("#tickets", "2")
    expect(pg.get_by_role("dialog")).to_contain_text("1,598.00")
    pg.screenshot(path=f"{OUT}/05-booking-modal.png")
    pg.click("button:has-text('Confirm booking')")
    expect(pg.get_by_text("Booked 2 ticket(s)")).to_be_visible()
    expect(pg.locator("article", has_text="Jazz Under the Stars")).to_contain_text("118 seats left")

    # Sell out the 3-seat Tech event
    pg.locator("article", has_text="Cloud & DevOps").get_by_role("button", name="Book").click()
    pg.fill("#tickets", "3"); pg.click("button:has-text('Confirm booking')")
    expect(pg.locator("article", has_text="Cloud & DevOps")).to_contain_text("Sold out")
    expect(pg.locator("article", has_text="Cloud & DevOps").get_by_role("button", name="Sold out")).to_be_disabled()
    pg.screenshot(path=f"{OUT}/07-sold-out.png")

    # My bookings + cancel
    pg.click("a:has-text('My Bookings')")
    expect(pg.locator("article", has_text="Jazz Under the Stars")).to_be_visible()
    pg.screenshot(path=f"{OUT}/08-my-bookings.png")
    pg.locator("article", has_text="Cloud & DevOps").get_by_role("button", name="Cancel booking").click()
    pg.click("button:has-text('Yes, cancel')")
    expect(pg.get_by_text("Booking cancelled")).to_be_visible()
    expect(pg.locator("article", has_text="Cloud & DevOps")).to_contain_text("cancelled")
    pg.wait_for_timeout(500)
    pg.screenshot(path=f"{OUT}/09-booking-cancelled.png")
    pg.click("a:has-text('Events')")
    expect(pg.locator("article", has_text="Cloud & DevOps")).to_contain_text("3 seats left")  # seats restored

    # Mobile layout
    m = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
    mp = m.new_page()
    mp.goto(BASE + "/login"); mp.fill("#email", "priya@demo.test"); mp.fill("#password", "Password123!")
    mp.click("button:has-text('Sign in')"); expect(mp.get_by_text("Upcoming events")).to_be_visible()
    mp.wait_for_timeout(500)
    mp.screenshot(path=f"{OUT}/10-mobile-dashboard.png")
    b.close()

print("CONSOLE/PAGE ERRORS:", errors if errors else "none")
print("E2E PASSED")
