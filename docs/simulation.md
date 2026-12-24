# How the demo data is made

No real students, tutors or payments are in this project. `server/src/seed.js` simulates January 5 to December 20, 2026
with a fixed random seed, so every run gives the same year.

| Part | Rule |
|---|---|
| Students | 1,300 sign-ups, following the school year, with steady growth |
| Subjects wanted | Math 38%, Science 24%, English 15%, Foreign Language 15%, History 8% |
| Tutors | 60, each with fixed weekly blocks. Math and Science tutors are mostly free in the daytime |
| Time wanted | Most demand is from 5 PM to 9 PM |
| Failed search | If no tutor is free, 55% try another time, up to twice |
| Price | $20 to $50 an hour. The site keeps 20% |
| Cancelling | Chance rises with days between booking and session: `1 / (1 + e^(3.0 - 0.16 * days))` |
| Refund | Full refund 24 hours or more before the session, none after that |
| Missed sessions | 11.5% without a reminder, 7% with one, plus 3 points for a first session |
| Reminder group | Random 50/50 split when the student signs up |
| Ratings | Depend on tutor quality. 62% of sessions get one |
| Coming back | More likely after 5 stars (86%) or 4 stars (80%) than after 3 or fewer (56%) |

Because the rules are known, the notebook can be marked against them. That is useful for checking a method, and it is also
why the findings say nothing about real tutoring sites.

The app also adds three sessions around today's date and two weeks of open time, so the demo accounts have something to do.
Those are not in the CSV files.
