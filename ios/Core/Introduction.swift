/// What a new account sees first. The website shows the same words
/// (`components/WelcomeModal.tsx`).
enum Introduction {
    struct Page: Equatable {
        let icon: String
        let title: String
        let body: String
    }

    static let pages = [
        Page(
            icon: "IconBox",
            title: "Inventory",
            body: "Everything you own, in one place. Add a photo, what you paid and what it is worth now."
        ),
        Page(
            icon: "IconFlame",
            title: "Purgatory",
            body: "Not sure you still need something? Park it here for 30 days. If you miss it, keep it. If not, let it go."
        ),
        Page(
            icon: "IconHeart",
            title: "Wishlist",
            body: "Tempted to buy something? Put it here and wait. When the wait ends, add it to your inventory or remove it."
        ),
    ]
}
