import type { GuideContent } from ".";

const en: GuideContent = {
  start: {
    title: "Getting started",
    summary: "What Gelbien is, where your data lives, and the first things to set up.",
    intro: [
      "Gelbien helps you see where your money goes and decide where it should go. You log what you spend, give each month a budget, list the bills that repeat, and save towards goals. In return you get a clear picture of every month: what's left, what's coming and what to change.",
      "Your data lives in a Google Sheet in your own Google Drive, called **Gelbien — your name**, created the first time you sign in. Gelbien can only open the files it creates, not the rest of your Drive, and it never asks for bank passwords. Everything you save goes into that sheet, so it's yours to open, back up or delete.",
      "Just curious? **Explore the demo** on the sign-in page loads sample data that stays in your browser. You can sign in with Google later from Profile.",
    ],
    steps: [
      { title: "Sign in with Google", body: "On the sign-in page, choose **Continue with Google** and keep the Google Drive permission checked: Gelbien needs it to create its spreadsheet. This happens once; after that you go straight to your dashboard." },
      { title: "Choose your language and currency", body: "Go to **Profile → Preferences**. Pick English, Português or Français, and the currency every amount is shown in. Both are saved in your sheet, so every device you use follows them." },
      { title: "Set your income and a budget", body: "On the **Budget** page, type your monthly net income and a spending limit for the categories you care about. Not sure what limits to use? **Suggest** works once you've logged a few weeks of expenses. See Budget below." },
      { title: "List your recurring bills", body: "Rent, phone, insurance, streaming: add them under **Recurring and commitments** on the Budget page. Gelbien then reminds you when they're due and sets that money aside in your budget before it leaves." },
      { title: "Log expenses as they happen", body: "Tap the gold **+** button whenever you spend. It takes a few seconds, and the more consistently you do it, the more useful every chart, number and suggestion becomes." },
      { title: "Optional: add your accounts and a goal", body: "On the **Goals** page, add your bank accounts and cards, then a goal such as a trip or a car. Once a month you update the balances, and Gelbien shows your net worth and when you'll reach each goal." },
    ],
    tips: [
      "The **month picker** at the top of every page sets the month you're looking at. The dashboard, budget and expense list all follow it. Tap the month name to jump to any month, or **This month** to come back. On the Expenses page it also offers **All time**.",
      "To come back to this guide: on a phone, tap your picture at the top right, then **Guide**; on a computer, use the **?** button at the top of every page, or **Guide** in the sidebar. It opens at the section for the page you were on.",
      "Gelbien works on phones and computers. On a phone, use your browser's **Add to Home Screen** to open it like an app.",
      "If a save fails (no connection, Google storage full…), Gelbien tells you why and keeps what you typed so you can try again. Nothing is lost.",
    ],
  },

  add: {
    title: "Adding an expense",
    summary: "The + button, receipts and AI, splitting a purchase, refunds, money in and edits.",
    intro: [
      "Logging an expense is what you'll do most, so it's built to take seconds. Open the **New expense** form with the gold **+** button (bottom centre on a phone, bottom right of most pages on a computer), the **Add expense** button in the sidebar, or by pressing **N** on your keyboard anywhere in the app.",
      "Only the amount and the category are required. Everything else makes your charts and suggestions sharper, and much of it fills itself in.",
    ],
    steps: [
      { title: "Amount and date", body: "The form is a ticket: the big number is the amount, so type it there. **When** starts as today; tap it to pick another day from the calendar (tap the month's name there to jump further back). Future dates aren't allowed: log things when they happen." },
      { title: "Where and what", body: "**Where** is the shop or place you paid (Costco, Uber, your landlord); **What** is what it was (weekly groceries, ride home). If you've bought from that merchant before, leaving the field fills in the category, subcategory, payment method and priority you used last time, and whether it's a fixed cost. If you picked a category first, it keeps it and fills in the rest from the last time there in that category. What you choose yourself is never changed. You'll see \"Filled from your history at…\"." },
      { title: "Category and subcategory", body: "On a phone, swipe the strip at the top: the category that stops in the middle is the one picked, and the ticket takes its colour. You can also tap one, or tap the category's name to see all of them at once. On a computer they're in view with their names: click one and the pointer moves to it. With more categories than fit, the first ones show and **More** opens all of them; put the ones you use most first on the Categories page. If a category has subcategories (Groceries → Supermarket, Bakery…), the ones you use most appear under its name, and **+5** (or however many are left) shows the rest; picking one is optional. Choosing a category also sets the priority you usually pick for it. You can change categories on the Categories page." },
      { title: "Paid with and priority", body: "**Paid with** is the card or account you used; the last one is preselected. **Priority**: Essential (you need it), Important (valuable but flexible) or Superfluous (nice to have). Be honest with priorities: they power the Essential vs. superfluous chart and the advice in your month review." },
      { title: "Save", body: "**Save** closes the form. On a computer, **Save & add another**, under it, keeps it open for the next one. Every save shows an **Undo** for a few seconds, in case you tapped too fast." },
      { title: "Scan a receipt (optional)", body: "On a phone, tap **Receipt** and take a photo or pick a file. On a computer, use **Add a receipt** at the top right of the ticket, drop a photo or PDF anywhere on the form, or paste it (Ctrl/⌘+V). Pasting or dropping one on any page starts a new expense with it. With an AI provider connected in Profile, Gelbien reads the amount, date, merchant, category and more. Fields it filled are tagged **AI**, and the ones it wasn't sure about get a ⚠ so you know what to check. Keep **Save to my Drive** on to store the receipt in a \"Gelbien Receipts\" folder in your Drive, or turn it off to use the receipt only to fill in the form." },
      { title: "Split one purchase across categories", body: "One receipt, several kinds of spending, like groceries plus a sweater at Costco? Tap **Split**, with the extras. Each part is a line with its amount. Tap a line, then pick its category at the top like for any expense. If you typed the total first, you only type the other parts: the first one **takes the rest**, so it always adds up. Type in that one yourself and the total becomes the sum of the parts. Say what each part was if you like, and use **Add item** to list several things and add them up. Each part counts in its own category's budget. **Single category** turns it back into one." },
      { title: "Expense or money in", body: "The coin at the top of the form says what you're entering: tap the other side to flip it. **Expense** is the usual. **Money in** is money that came in outside your income: a gift, a side job, something you sold, cashback, interest. It isn't spending, so the ticket turns green and asks for less: the kind of money it is, the amount, who it came from, what for and when." },
      { title: "What money in does", body: "Money in is extra for the month it's dated in; you don't decide where it goes, since it wasn't planned. It first covers the categories that went over their limit, the biggest overspending first (the Budget page and the dashboard say they're covered; point at it, or tap it on a phone, to see why), and whatever's left counts as saved that month: it adds to the month's income, savings and savings rate. Your limits don't change. Before you save, **Where it goes** says how much covers overspending and how much is saved, with each category it covers below. It shows in the Expenses list in mint with a +, and tapping it opens it to edit or delete." },
      { title: "Extras: notes, recurring, fixed costs and refunds", body: "The extras are at the bottom of the ticket on a phone and on its right side on a computer. Tap one to switch it on: it turns gold, and what it needs opens on the ticket. Tap it again to switch it off. **Note**: anything you want to remember. **Recurring**: links this payment to one of your recurring bills, or adds it to the Budget page as a new one (see Recurring bills). **Fixed cost**: the same every month, like rent or a phone plan, so it doesn't count as day-to-day spending; Gelbien switches it on by itself in categories where you usually do. **Refund**: money back from a purchase; it comes off what you spent in that category and shows in green." },
      { title: "Pay in installments", body: "Bought something in installments on a card (parcelado)? Switch on **Installments**, with the extras: choose how many, whether there's interest (then type the total with interest), and whether the first falls this month or next (next when you bought after the card's statement closed). Gelbien saves one expense per month (*Laptop · 3/12*), each in its own month's budget, so next month already counts its part. The last installment takes the leftover cents, so the total is exact. What's still to pay counts as a debt in your net worth." },
      { title: "Edit or delete", body: "Tap any expense (in the Expenses list, or in lists like Top expenses) to open it again. Change what you need and save, or delete it with the trash button (**Delete**, under Save, on a computer). Deleting asks for confirmation and offers Undo." },
    ],
    tips: [
      "No AI connected? Everything still works; you just type the fields yourself.",
      "AI requests go straight from your browser to the provider you chose. Your key is stored only in your browser.",
      "Log in the moment, even roughly. A rough expense today is worth more than a perfect one you forget.",
    ],
  },

  dashboard: {
    title: "Dashboard",
    summary: "Your month at a glance: what's left, what's due and where the money went.",
    intro: [
      "The dashboard answers one question: how am I doing this month? Everything on it follows the month picker at the top and updates as soon as you add an expense. Here it is from top to bottom.",
    ],
    steps: [
      { title: "Banners: things to do now", body: "They only appear when needed. **Time for your monthly check-in** asks you to update account balances (see Goals). **\"Month\" is over: here's how it went** opens the review of the month that just ended. **Were these paid?** lists recurring bills charged recently with no expense logged: tap **Paid** (or **All paid**) to log them, or ✕ to skip one this time." },
      { title: "The big number: spent this month", body: "How much you've spent, what share of your budget that is, and the change from last month. The tag beside it says whether you're **on track** (and where the month is heading), heading over, or already over. The bar is your whole budget: gold for what's spent, striped for bills still to pay, empty for what's free, and a gold coin where your plan says spending should be by today (bills on their due dates, the rest spread evenly), so a big rent payment early on doesn't look like overspending. Under it: **Free to spend** after those bills, **Per day** (spend less than that each day and you'll finish the month on budget) and **Bills still due**. For a past month the tag shows how the month ended. On a phone the card is shorter: what you've spent, then the same budget as a donut with what's still due, what's free and the budget beside it, and your daily allowance underneath. The donut turns amber when you're heading over and red once you're over." },
      { title: "The tiles", body: "**Saved** (or **Deficit**): net income minus spending, with your savings rate. **Daily average** of your spending. **Superfluous**: what went to things you marked superfluous. **Runway**: how many months your savings would cover your budget, plus 10% for what plans miss, if your income stopped (without a budget, your usual spending; it needs your accounts in Goals); under 3 months shows red, 3 to 6 amber, 6 or more green. Then **Fixed costs**, number of **Transactions**, **Recurring / mo** (bills and subscriptions per month) and what you've spent this year." },
      { title: "The charts", body: "**Spending pace**: your cumulative spending against the planned pace and against last month. The planned pace puts each recurring bill (and any fixed cost you've logged) on the day it's due and spreads the rest of your budget evenly, so rent on the 1st shows up as a step at the start instead of making you look ahead of pace all month. In the current month a dashed **Forecast** carries on to the last day: what you've spent, plus the bills still due on their dates, plus your usual day-to-day spending (the average of your last three months, bills left out) for each day left. The shaded band around it is how much a normal month varies, and the box above says where you're heading and how far over or under plan that is (it also shows in the tag beside the big number at the top). **Where it went**: each category's share. **Budgets by category**: each category against its limit, with **Commitments** (installments and loans: due vs. paid) first. **Upcoming bills**: the next 30 days (tick ✓ to log one you've already paid). **Goals**: each goal's progress and when it lands (with the same On track, Behind and Waiting tags as the Goals page), and your net worth with its last six months. **Commitments**, only while you have installments or loans to pay: what they take this month, what's still owed and when each one ends, like the card on the Budget page. **12-month trend**: income, spending and savings by month; extra money (gifts, side jobs) stands on top of the income in mint. **Daily spending**: a calendar where brighter means a heavier day. **Money flow**: from income to categories and savings, with extra money as its own mint stream. **Top merchants**: where your day-to-day money went this month, by amount or by number of visits, with places that are new to you tagged (bills and fixed costs are left out, or rent would top it every month); tap one to see its expenses. Then **Top expenses**, **Payment methods**, **Savings projection**, **Spending by priority** (essential, important and superfluous for each of the last six months, in amounts or as a share of what you spent, with a line saying whether superfluous is going up or down) and, on a computer or tablet, **Year at a glance**." },
    ],
    tips: [
      "Every chart has a table button in its corner that swaps the picture for the exact numbers.",
      "Charts show your biggest categories and group the rest as \"Everything else\" so they stay readable.",
      "Look at past months with the month picker: the dashboard becomes a summary of that month.",
    ],
  },

  expenses: {
    title: "Expenses",
    summary: "Everything you've logged: search, filter, edit, delete or export.",
    intro: [
      "The Expenses page lists everything you've logged, newest first (within a day, the last one you added on top), with each day's date down the side. At the top is what the list adds up to and how many expenses it shows. It follows the month selected at the top of the page; tap the month and choose **All time** to see your whole history.",
    ],
    steps: [
      { title: "See the month day by day", body: "The strip is the month, one block per day: the brighter the block, the more you spent. Point at a day, or slide your finger along the strip, to see its total. Click it, or let go, and the list jumps to that day. The strip follows your filters, so picking a category shows the days you spent on it, in its colour." },
      { title: "Find an expense", body: "Type in the search box to match descriptions, merchants, notes and categories. On a computer, the filters are always open beside the list: the categories with what you spent on each, then priority, payment method and sorting. On a phone, **Filters** opens them all at once, and the button stays with you as you scroll down the list. Pick as many as you like: two categories show the expenses of both, and adding a payment method keeps only the ones paid that way. Tap one again to remove it." },
      { title: "Clear the filters", body: "Whenever something is filtered, **Clear** appears beside the number of expenses and brings everything back in one tap. On a phone, it's also at the top of the Filters panel, and it's the ✕ on the Filters button that follows you down the list." },
      { title: "Read a row", body: "Each row has its category's icon, the description, its subcategory (or category), the merchant and the amount. Small icons mark recurring expenses (↻), purchases split across categories, and attached receipts (📎). Refunds appear in green, and money in, like a gift, with a +." },
      { title: "Edit or delete", body: "Tap a row to open it in the expense form, with its priority, payment method and notes. Change anything and save, or delete it. A split purchase opens with all of its parts." },
      { title: "Export", body: "The download button beside the total opens the export, with a preview of what you'll get. **Image** is the period at a glance on a ticket: the total, the days (or months) and your biggest categories, to send or post. **PDF** lists every expense by category, each with its subtotal, and the total at the end: good for taxes, a reimbursement or your accountant, with text you can search and copy. **Spreadsheet** is the plain list (CSV), for any spreadsheet app. Choose the **Period**: one month or several, any two dates, or all time. **Filters** start as they are on the page and you can change them here without changing the page; the file says which ones were on. Then **Download** it, or use **Save or share** on a phone." },
    ],
    tips: [
      "On the Budget page, tapping a category opens this list already filtered to that category for the month; on the dashboard, tapping a merchant opens it with that search.",
      "Search plus **All time** is the quickest way to answer \"when did I last pay for…?\"",
    ],
  },

  budget: {
    title: "Budget",
    summary: "Your income, a limit per category, and how the month is going against the plan.",
    intro: [
      "A budget is a plan for your income: how much you allow yourself in each category, and what's left to save. Gelbien compares that plan with what you actually spend, all month long, so you can correct course before the month is over instead of finding out afterwards.",
      "A good first budget doesn't need to be perfect. Start from what you really spend, then nudge one or two categories down each month.",
    ],
    steps: [
      { title: "Two sides: this month, and the plan", body: "The coin at the top of the page flips between them. **This month** shows how the month is going, the side you'll look at most. **The plan** is where you set your income and your limits; until you have one, the page opens there." },
      { title: "Enter your income", body: "Flip the coin to **The plan**. Beside the limits (under them on a phone), type your monthly **Net income** (after taxes) in the green field and what you earn **before taxes** under it, to see how much goes to taxes. Gelbien uses the net amount, what actually reaches your account, for everything else. Below, **Planned** is what your limits add up to and **Left to save** is what remains. If the plan is bigger than your income, it turns red: **More than you earn**." },
      { title: "Set a limit per category", body: "Under **Spending limits**, type a monthly amount on each category's bar, which shows how much of it this month's spending takes. Leave it empty if you don't want a limit. Under the name is what you **usually** spend there (your average of the last 3 months): tap it to use it. Installments and loans don't need a limit: what they take this month is already in **Planned**, and their payments don't count against their category's limit. The list starts with where you've spent the most; switch to **Category order** to keep your categories' order (Gelbien remembers your choice)." },
      { title: "Get a head start", body: "**Suggest** fills every limit with your average spending in that category over the last 3 months (leaving out installments and loans), rounded up to the nearest 10. **Copy last month** copies the previous month's plan. Both only fill the form; nothing is saved until you press Save." },
      { title: "Choose the months it applies to", body: "Over the save button: **Every month** saves it as your default budget, used by every month that has no plan of its own. **\"Month\" only** saves a custom plan for just this month, for a holiday month say. A month with a custom plan says **Custom budget for this month**, with **Use default** to go back." },
      { title: "Save", body: "**Save the plan**, and the coin flips back to the month. On a phone the button is in a bar that appears at the bottom once you've changed something, with what's left to save. You can flip to **This month** before saving to see what your changes would do to it. **Reset** throws them away. If you try to leave the page or change months first, Gelbien asks whether to save." },
      { title: "Follow the month in Plan vs. actual", body: "The green card is your whole plan. Its green part is what you've spent, the striped part is the bills still to pay, and the thin **today** line is where you'd be at the planned pace (bills on their due day, the rest of the budget spread evenly). The big number is what's **Free to spend** this month, once those bills are set aside. Under it: **Spent**; **Bills still to pay**; **Pace**, how far under or over that line you are; and **Extra money**, when some came in (a gift, a side job), with how much covered categories that went over and how much is saved. Go over the plan and the end of the card turns red. Once the month is over, the big number is what was **Left over** from the plan, or how far you went over it, and **Saved** compares your savings with the planned ones." },
      { title: "Check each category", body: "Each category is a bar, filled with its colour by what you've spent and striped for its bills still to come, with what's left of its limit once those are paid. **Needs a look**, at the top, only holds the ones that really went off budget: past 130% of their limit, or over it by more than 2% of your whole plan, bills still to come included. One that's a few dollars over stays with the others under **On track**, its amount in amber and the reason under its name (*Short after paying Netflix*). **Nearly all used** appears past your warning level (85% of the limit by default, adjustable in Profile), unless it's only bills you planned for. **Over, covered by extra money** is in mint: point at it, or tap it, to see what paid for it. Tap a category to see its expenses for the month, or tap its icon for a quick look: one bar of what each subcategory took against the limit, how much is left or over, and how many expenses that was (installments and loans in it are noted apart, since they count under Commitments)." },
      { title: "Review the month when it ends", body: "When a month is over, open its review from the dashboard banner or from **See the month review** on the Budget page. It shows what you spent and saved, your net worth, and **What to change**: a limit you keep going over (raise it, or plan to cut back), one you never use (lower it and free money for goals), spending with no limit, subscriptions you're unsure about. Then plan vs. actual per category, what changed compared with your usual, and your biggest expenses. **Plan \"next month\"** takes you straight to the next budget." },
    ],
    tips: [
      "Categories without a limit still count in your spending; Plan vs. actual tells you how much went to them.",
      "A simple rule of thumb many people start with: about half of your net income for needs, under a third for wants, and at least a fifth for savings and debt.",
    ],
  },

  recurring: {
    title: "Recurring bills, subscriptions and loans",
    summary: "Rent, utilities and subscriptions, then installments, loans and mortgages: reminders, the ✓ to log them, and paying debt off sooner.",
    intro: [
      "Recurring expenses are payments that repeat: rent, phone, insurance and utilities (**bills**), Netflix, Spotify or the gym (**subscriptions**). Listing them lets Gelbien remind you when each is due, set the money aside in your budget before it leaves your account, and show what they really cost per month and per year.",
    ],
    steps: [
      { title: "Add one", body: "On the Budget page, under **Recurring and commitments**, tap **Add recurring**. It's the same ticket as an expense. The coin at the top flips between **Bill** and **Subscription**. Pick the category, type the amount and, beside it, how often it's charged (weekly up to yearly). Then the **Name**, who it's **Charged by** (logged with each payment), **When** (a day of the month, or the date of the next charge for other cycles) and how it's paid. **Next 12 months** marks every month it's charged and adds them up; a ✓ means this month's is already logged. Subscriptions also get a **Worth it?** rating. The extras: **Note**, **Free trial** with the date it ends, **Paused** and, for one you already have, **Cancelled**." },
      { title: "Or add it while logging an expense", body: "In the expense form, switch on **Recurring**, with the extras. Pick which recurring expense this payment is, or **Add a new one**: it's added to the Budget page with this expense's amount, category and merchant, repeating from its date." },
      { title: "Log each payment", body: "When a bill's date arrives, it appears in **Were these paid?** on the dashboard: tap **Paid** to log it. The Budget page has them all, under **Recurring and commitments**: one whose day has passed with nothing logged comes first, with a **Log it** button, in case you forgot it. The others have a small ✓, also to log one early (it's logged today). Logged charges show a green ✓ and the date; hover over it (or tap it on a phone) to remove that expense, and Gelbien asks for confirmation first." },
      { title: "See the month day by day", body: "The line of days at the top of that card (a small calendar on a phone) shows what's charged when, loans and installments too: faint once it's paid, striped until then, ringed in gold when its day passed with nothing logged. The amounts under the days are still to pay. Press a day to see what it is and log it from there. On a computer, pointing at a bill lights up its day, and the other way around." },
      { title: "See what they cost", body: "**Bills** and **Subscriptions** are listed apart, each with what they cost you per month and per year. Subscriptions are usually the easiest place to cut. Free trials are flagged with their end date, and what they'd add a month, so you can cancel in time." },
      { title: "Loans and financing", body: "Mortgages, car loans, personal and student loans, leases: on the Budget page, under **Commitments**, tap **New** (its coin flips between **Installments** and **Loan**). Pick the kind, type the price, the **Down payment** (with 5%, 10% and 20% shortcuts while you type), the interest and the **Term** (the usual ones, any number of payments, and the day of the first one). Beside Save, three points sum it up: what you owe, what you pay each month and when it's paid off. If you only know the monthly payment (a lease, say), tap **Home price** over the amount and choose **Monthly payment**. The extras: **Lender**, **Note**, **Decreasing** (SAC: payments higher at first, less interest overall) and **Net worth**, which puts the home or car in Goals as an asset and what you owe as a debt. A car is set to lose about 15% of its value a year (change it right there), so each check-in starts from what it's likely worth, not the price you paid. The down payment isn't counted as spending: it comes from savings. Changing a running loan's price, rate or term later recalculates it from the first payment (payments logged at the old figure are corrected too), so do that only to fix a mistake; for a new rate from now on, or to pay more, use **Simulate**." },
      { title: "Each payment, like a bill", body: "Loan payments show up in **Upcoming bills** and, once due, in **Were these paid?** (tap ✓ when it's gone out, even for an automatic debit), count in the budget's money already spoken for and in the month-end forecast, and carry their number (*Car loan · 15/60*). At the monthly check-in, a loan's balance is filled in from its plan. Editing a payment or an installment in Expenses keeps it linked to its plan. A loan's progress (*3 of 300*), what's still owed and its next payment follow the payments you've marked paid, even one paid ahead of time; payments from before you added the loan count as made." },
      { title: "Pay it off sooner", body: "Tap a loan in **Commitments**, then **Simulate**: its ticket turns over. Move **Extra every month** or **One-time payment** and the chart, the payment and the date it's paid off follow, with how much sooner that is and the interest saved. **What you owe** shows the balance going down, with and without paying more, and marks today. **Where it goes** shows each year's payments split into principal, which pays the loan down, and interest: early on, mostly interest; the years you no longer pay go empty. The extra every month is added to each regular payment: still one payment a month, just bigger, logged or asked about like any other. Under the one-time payment, choose when it's paid and what it does: **to finish sooner** (your payments stay the same and the loan ends earlier) or **to pay less each month** (the end date stays, every payment after it gets smaller). **Save** keeps it on the loan; **Reset** puts it back; closing changes nothing. To stop an extra, move it back to 0 and save: payments already made keep it. Check your lender's prepayment rules first." },
      { title: "Paid extra this month?", body: "When you pay more than the regular payment, open the loan, tap **Simulate** and move **One-time payment** to the amount. Tap its date, choose **Paid today** (or the day it was paid), then where the money came from: **from this month** (also logged as an expense, so it counts in the month's budget) or **from savings** (recorded on the loan only). Then **Save**. The regular payment stays as it is, and the extra comes off what you owe right away. Each one is listed under **On this loan**, where ✕ removes it. Paid from this month's money, it's part of the budget's Commitments line (planned and paid), so it never counts as overspending. Deleting its expense in Expenses takes it off the loan too (and Undo puts it back); editing the expense's amount or date updates it." },
      { title: "A new interest rate", body: "When a mortgage renews or a variable rate moves, open the loan, tap **Simulate**, then **New rate** under the sliders. Choose the payment it starts from and the new rate, then what it changes: **Keep the end date** (the payment changes so the loan ends when it would; most renewals work like this) or **Keep the payment** (the end date moves, like a variable rate with fixed payments). If the old payment wouldn't even cover the new interest, the payment goes up instead. Payments before then stay exactly as they were, and payments already logged don't change. With decreasing payments (SAC), the same part of the loan is paid every month, so only the interest moves. Canadian mortgages are worked out with interest compounded twice a year." },
      { title: "Commitments", body: "At the end of the **Recurring and commitments** card are your installments and loans: how much of each is paid, what it takes a month and until when, and its last and next months. **Loans are logged here**: what you owe only goes down once a payment is logged, so press its month, or the **Log** button that shows up when its day has passed. **Installments log themselves**: all their payments were added with the purchase. Below is what's still owed and the money that frees up when each one ends, with a link to put it toward a goal. Tap an installment purchase to see its installments, or **Cancel the rest** after a refund. The dashboard has a timeline of when each one ends." },
    ],
    tips: [
      "An expense you type yourself counts as paid if it's in the same category and mentions the bill's name or merchant. There's no need to link it by hand.",
      "Bills still to pay this month are taken out of what's left to spend, on the dashboard and in Plan vs. actual.",
      "Pause or cancel a subscription instead of deleting it to keep its history. Paused and cancelled ones stop counting in your totals.",
      "Your month review lists the subscriptions you rated Maybe or No under Worth it?, with what they cost per year.",
    ],
  },

  goals: {
    title: "Goals, accounts and net worth",
    summary: "Save for something specific, track your accounts with a monthly check-in, and watch your net worth.",
    intro: [
      "The Goals page has three parts: your **goals** (a car, a down payment, a trip), your **accounts** (where the money actually is) and your **net worth** (everything you have minus everything you owe).",
      "Gelbien never connects to your bank. Instead, once a month you type in each account's balance, a two-minute **monthly check-in**. That keeps goals, net worth and runway honest without sharing a single password.",
    ],
    steps: [
      { title: "Add your accounts", body: "In **Accounts**, tap **Add account**: a name, the bank or institution, the type and the current balance. Types come in two kinds: what you have (chequing, savings, investments, cash, property such as a home or car, or other) and what you owe (credit card, line of credit, loan, mortgage). For a debt, type the amount you still owe; it's subtracted from your net worth. For property, **Loses value each year** says how fast it depreciates (about 15–20% for a car, 0 for a home): the check-in then starts from that estimate, and you type what it would sell for." },
      { title: "Do the monthly check-in", body: "On your check-in day (the 1st by default; change it in the Accounts card), a banner reminds you. Tap **Monthly check-in**, type each balance as your bank app shows it today, and save. **Add reminder to calendar** adds a monthly reminder to your phone or computer calendar." },
      { title: "Create a goal", body: "Tap **New goal**: a ticket like an expense's. Pick what it's for (**More** has them all and, at the end, **Custom**: any icon in any colour), type the **Target amount** and, if you have a date, **I want it by**. The coin at the top says where the money is. **Accounts**: tap the ones it's **Kept in**, and progress follows their balances at every check-in. **By hand**: type what you've saved so far, and use **Add money** each time you set more aside. Beside Save, three points sum it up: what you have, what goes in **each month** (type it right there) and when you'll reach it, with how early or late that is. **Yearly return** is what the money earns until then: about 0% for cash, 3% for savings, 5% for investing." },
      { title: "Choose when contributions go in", body: "They go in every month from now, unless you switch on an extra. **Starts later**: pick a month, or another goal to wait for (each says when it's reached), so you can line goals up, the car first, then the trip; a line shows when the first one goes in. **Skip months** leaves out the months you can't save every year, like December for the holidays; tap a month to skip it, tap again to bring it back. While a goal waits or skips, what's already saved keeps earning its return. Every date on the page, and how early or late it is, takes this into account. For a goal you already have, **Paused** stops it for now and **Achieved** marks it as done." },
      { title: "Read a goal card", body: "The top of each card fills with the goal's colour as you save: what you have so far, the target and how far along you are. Under it are two things. First, **when you'll get there** at your current pace and, with a target date, how early (green) or late (amber) that is. Second, what goes in **each month**; when nothing goes in this month, it says why instead (**waiting** for another goal, **from** a later month, or **off this month**) and the colour turns striped. Tap the card to change the goal, **+** to add money to one you track by hand, and **Simulate** to see what a late goal needs each month to be on time. A goal you've reached becomes a single gold line." },
      { title: "Simulate", body: "**Simulate**, on a goal's card or its ticket, turns the ticket over. Move **Every month** to change what goes in, **Deposit now** or the **Yearly return** (with shortcuts for cash, savings and investing): the chart compares the new plan with the one you have, marks your date, and the date you'd reach it follows. Under the slider you see what would be left of your monthly savings after all your goals. **Try** gives you amounts to start from, each with the date it gets you there: **On time** for your date, **Cut superfluous** adds what you spend on things you marked superfluous, and **Account growth** is what your accounts grew by lately. **Save** keeps the new contribution, **Reset** puts the old one back, and closing changes nothing." },
      { title: "Check the monthly plan", body: "The big number in **Monthly plan** is what's **Free after your goals** this month; your **Planned savings** (from your budget: income minus planned spending) are across from it. Without a budget, it uses what you've been saving lately, **Usual savings**. The bar gives each goal its colour: point at one, or touch it on a phone, to see what it is. If your goals need more than you save, the big number turns red, **Short by** says how much, and the part of the bar past your savings is hatched in red, so you can adjust a goal or your budget. Below it, one line for each: the goals getting a contribution this month; the ones that start later, wait for another goal or skip it, under **Nothing this month**; and what you've **Actually saved** on average in the last full months, in amber when it's under the plan." },
      { title: "Try a loan before taking it on", body: "**Loan calculator** (on the Goals page, or **Simulate**, beside Commitments on the Budget page) opens the same ticket as a new commitment. Type the price, the down payment, the interest and the term, then turn it over with **Simulate** to see what you'd owe over the years, where the money goes, what share of your take-home pay each payment takes, and what paying more would save. Nothing is saved until you tap **Save**, which adds it to your Commitments. What you typed stays in this browser for next time." },
      { title: "Watch your net worth", body: "**Net worth** shows your assets, your debts and the total, month by month, starting from your first check-in. It's the single best number for long-term progress." },
    ],
    tips: [
      "Closed an account? Mark it **Closed / hidden**: it counts as zero from then on and your net worth history stays intact. Deleting an account with past balances closes it the same way; delete it again once closed to erase it with its history.",
      "The dashboard's **Runway** tile and **Savings projection** chart use these balances.",
    ],
  },

  chat: {
    title: "Chat",
    summary: "Ask questions about your money in plain words, answered from your own data.",
    intro: [
      "Chat is an AI assistant that reads your expenses, budget, recurring payments, accounts and goals before answering. Ask what you'd ask a friend who's good with money: \"How much did I spend eating out this month?\", \"Where could I cut $200 next month?\", \"Which subscriptions should I reconsider?\", \"Am I on track for my savings goal?\"",
    ],
    steps: [
      { title: "Connect an AI provider", body: "Chat needs AI. In **Profile → AI assistant**, choose **Claude** (pay-as-you-go with your own key from console.anthropic.com, usually a few cents per question) or **Gemini (free)** (a free key from aistudio.google.com, no card needed). Paste the key and tap **Test connection**." },
      { title: "Ask", body: "Type a question, or tap one of the suggestions to start. Answers appear as they're written; **Stop** ends one early. Follow-up questions keep the context of the conversation." },
      { title: "Start over", body: "**New chat** clears the conversation. Chats are kept in this browser only." },
    ],
    tips: [
      "The same AI connection also reads receipts and helps translate categories.",
      "Requests go straight from your browser to the provider; your key never touches Gelbien's server.",
      "On Gemini's free tier, Google may use your prompts, including your spending data, to improve its products.",
      "AI can make mistakes and isn't financial advice. Double-check important numbers on the dashboard or the Budget page.",
    ],
  },

  categories: {
    title: "Categories and payment methods",
    summary: "Organise spending your way: categories, subcategories, icons, colours, order and payment methods.",
    intro: [
      "Categories decide how your spending is grouped everywhere: budgets, charts and the expense form. Gelbien starts you with a sensible set; make it yours on the **Categories** page (in the sidebar on a computer, or behind your picture at the top right on a phone).",
      "A good set of categories is small enough to pick from in a second (around 10–15) and matches the decisions you want to make. Use subcategories for detail instead of adding more categories.",
    ],
    steps: [
      { title: "Rename, recolour, change the icon", body: "Tap a category's name to rename it; every expense and budget that uses it is updated too. Tap its icon to choose a colour and an icon." },
      { title: "Subcategories", body: "Tap the arrow on a category to open it, then add subcategories (Groceries → Supermarket, Bakery, Butcher). Tap a subcategory to rename it (press Enter to keep the new name, Esc to cancel); every expense and recurring expense that uses it is updated when you save. ✕ removes one." },
      { title: "Change the order", body: "Use the up and down arrows. It's the order of the category buttons in the expense form, so put the ones you use most at the top." },
      { title: "Add, hide or delete", body: "**Add category** creates a new one. **Hide** keeps a category out of the expense form while keeping its history. **Delete category** removes it, or hides it instead if expenses already use it, so your history stays intact." },
      { title: "Payment methods", body: "On the right (below, on a phone) are the cards and accounts you pay with. Add new ones, rename them (past expenses and recurring payments are updated too), tap an icon to change its look, reorder them with the arrows (the first one is the default for new recurring expenses) or remove one with ✕." },
      { title: "Save", body: "Changes wait in the bar at the bottom until you press **Save**, or **Reset** to undo them." },
      { title: "Translate", body: "Changed the app's language? **Translate categories** renames the built-in categories and payment methods into it and, with AI, the ones you created. You review every name before anything changes." },
    ],
  },

  profile: {
    title: "Profile",
    summary: "Language, currency, AI, your spreadsheet, backups and signing out.",
    intro: [
      "Profile holds your account and settings. On a phone, tap your picture at the top right, then **Profile**; on a computer, use the bottom of the sidebar.",
    ],
    steps: [
      { title: "Account", body: "Shows who's signed in, or Demo. In the demo, **Sign in with Google** switches to your own account. **Categories** is a shortcut to that page. **Sign out** leaves this browser; your data stays safe in your sheet." },
      { title: "Preferences", body: "**Language** and **Currency** apply everywhere and sync to your other devices through your sheet. **Monthly savings goal** is what you'd like to save each month; the chat takes it into account when you ask for advice. **Warn me when a budget reaches** sets when a category turns to Watch out." },
      { title: "AI assistant", body: "Choose **Off**, **Claude** or **Gemini (free)**, paste your key (**Get a key** opens the provider's page), pick a model and **Test connection**. The key is stored only in this browser, so add it on each device you use." },
      { title: "Your data", body: "**Open in Google Sheets** opens your spreadsheet. **Sync now** re-reads it. **Backup (JSON)** downloads everything and **Expenses (CSV)** your expenses; **Restore backup** replaces all your data with a backup file. **Import spreadsheet (.xlsx)** reads expenses, categories, budget, income and subscriptions from a Money Sheet–style workbook, then lets you **Add to existing** data or **Replace all data**." },
      { title: "Offline cache", body: "A copy of your data lives in this browser so Gelbien opens instantly. **Clear cache** forgets that copy (your sheet isn't touched) and loads everything fresh, which is handy if something looks out of date. In the demo, **Reset demo data** starts the sample over." },
    ],
  },

  concepts: {
    title: "Key ideas",
    summary: "The terms you'll see in Gelbien, explained.",
    intro: ["A short glossary. If a number on screen ever puzzles you, its explanation is probably here."],
    terms: [
      { term: "Net income", body: "What reaches your account after taxes and deductions. Budgets, savings and the savings rate are all based on it." },
      { term: "Budget (spending limit)", body: "The most you plan to spend in a category in a month. A plan, not a punishment: adjust it when life changes." },
      { term: "Default vs. custom budget", body: "Your default budget applies to every month. A custom budget replaces it for one month only, like December with gifts or a month with a trip." },
      { term: "Planned savings", body: "Net income minus your planned spending: what the budget leaves for saving. If it's negative, the plan is over-allocated." },
      { term: "Savings rate", body: "The share of your net income you didn't spend: (income − spending) ÷ income. A 20% savings rate means you kept $1 of every $5." },
      { term: "Pace", body: "Where your spending should be by today if the month goes to plan: your recurring bills on their due days, plus the rest of the budget spread evenly. Ahead of pace means you're spending faster than that, so expect to end over budget unless you slow down." },
      { term: "Installments (parcelado)", body: "A purchase paid in equal monthly parts. Each part counts in its own month's budget, and what's left counts as a debt in net worth." },
      { term: "Price and SAC", body: "Two ways to pay off a loan. Price: the same payment every month, mostly interest at first. SAC: the same share of the debt every month plus that month's interest, so payments start higher and drop, and the total interest is lower." },
      { term: "On track · Watch out · Spot on · Over", body: "A category's status: under your warning level, past it (85% of the limit by default), right at the limit (shows as 100% without going over), or above the limit. No limit means the category has no budget." },
      { term: "Fixed vs. variable", body: "Fixed costs are the same every month (rent, phone); variable ones change (groceries, fuel). Variable costs are where day-to-day choices make a difference." },
      { term: "Essential · Important · Superfluous", body: "How much you need an expense. Essential: you'd pay it no matter what. Important: valuable, but there's room to choose. Superfluous: nice to have, and the first place to look when you want to save more." },
      { term: "Bill vs. subscription", body: "Both repeat. Bills are obligations (rent, utilities, insurance); subscriptions are services you chose (streaming, apps, gym) and can usually cancel. Only subscriptions get free trials and a Worth it? rating." },
      { term: "Bills still to pay", body: "Recurring charges due later this month with no expense logged yet. Gelbien counts them as already spent when it tells you what's left." },
      { term: "Monthly check-in", body: "Once a month you type each account's balance. It's how Gelbien knows your net worth and goal progress without connecting to your bank." },
      { term: "Net worth", body: "Everything you have (accounts, investments, cash) minus everything you owe (credit cards, loans)." },
      { term: "Runway", body: "How many months your savings would cover your budget, plus 10% for what plans miss, if your income stopped (without a budget, the average of your last three full months). A plan is steadier than real months, which swing with one-off costs. It's the measure of an emergency fund, where three to six months is the usual advice. It counts money you could actually live on (bank accounts, cash and investments, minus cards and lines of credit), not a home, a loan or a mortgage, as of the end of the month you're looking at." },
      { term: "Expected yearly return", body: "How much a goal's money grows by itself each year: about 0% in cash, a few percent in a high-interest savings account, more (with ups and downs) when invested." },
      { term: "Split purchase", body: "One payment divided between categories, so each part counts in the right budget." },
      { term: "Refund", body: "Money back from a purchase. It's recorded as a negative expense and lowers that category's spending." },
      { term: "Money in", body: "Money that came in outside your income (a gift, a side job, something sold). It's extra for its month: it covers the categories that went over, biggest first, and the rest is saved. It's never counted as spending, and your limits don't change." },
    ],
  },

  faq: {
    title: "Questions",
    summary: "Privacy, your spreadsheet, devices, costs and more.",
    intro: [],
    faq: [
      { q: "Where is my data, and who can see it?", a: "In a Google Sheet in your own Google Drive. Gelbien can only open the files it created, not the rest of your Drive. Nobody else sees your data unless you share the sheet yourself. The demo keeps its sample data in your browser only." },
      { q: "Can I edit the spreadsheet directly?", a: "Yes. Gelbien re-reads it after every change and whenever you sync: the cloud icon at the top on a computer, or on a phone your picture at the top right, then Sync now. Change values freely, but don't rename or delete its tabs, its header row or the id column, or Gelbien won't recognise the layout." },
      { q: "Do I need to connect my bank?", a: "No, and Gelbien will never ask you to: it doesn't take bank credentials at all. You log expenses yourself (or from receipts), and balances come from your monthly check-in." },
      { q: "Does it cost anything?", a: "Gelbien doesn't need any paid service. AI is optional: Gemini has a free tier, and Claude charges a few cents per use to your own key." },
      { q: "Can I use it on my phone and my computer?", a: "Yes. Sign in with the same Google account on both and your data stays in sync through your sheet. If something you just added doesn't show on the other device, sync it (the cloud icon at the top, or your picture → Sync now on a phone). Your AI key is per browser, so add it on each device." },
      { q: "A save failed. Did I lose my changes?", a: "No. Gelbien explains why (no connection, Google storage full, Google busy) and keeps what you typed so you can try again in a moment." },
      { q: "Something looks wrong or out of date.", a: "Sync first (the cloud icon at the top, or your picture → Sync now on a phone). If that doesn't help, Profile → Clear cache loads everything fresh from your sheet. Your sheet itself is never touched." },
      { q: "How do I start the demo over, or leave it?", a: "Profile → Reset demo data starts the sample over. To use your own data, tap Sign in with Google in Profile." },
      { q: "How do I see the welcome tour again?", a: "At the top of this guide, tap Replay the welcome tour." },
      { q: "How do I delete my data?", a: "Your data is the spreadsheet in your Drive: delete it there (and empty the trash), then sign out. To remove Gelbien's access as well, go to your Google Account → Security → Third-party apps & services." },
    ],
  },
};

export default en;
