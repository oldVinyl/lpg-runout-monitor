# How this compares, and what to read

## What already exists

| System | How it measures | What it tells you | What's missing |
|---|---|---|---|
| Hobby and student builds, such as [IRJET v8i6387](https://issuu.com/irjet/docs/irjet-v8i6387) | Load cell and ESP32 | Weight, and books a refill at a set level | The same level for every kitchen |
| Builds with a days-left figure, such as [this ESP32 and Flask one](https://www.atlantis-press.com/article/126028544.pdf) | Load cell, HX711 and ESP32 | One number, from a fitted line | No range, and no link to delivery time |
| [LPG Smart Guard](https://mdpi.com/2673-4591/82/1/9) | Load cell | Projected days left | Same |
| [PayGo Energy](https://techcabal.com/2020/06/16/paygo-energy-cylinder-gas-meter-saisan-japan/) | Smart meter on the cylinder | The company sees who is about to run out | Sits in the gas line, and is tied to one supplier |
| [KopaGas](https://www.gsma.com/mobilefordevelopment/programme/m4dutilities/kopagas-mobile-enabled-pay-as-you-cook-service-in-tanzania) | Smart meter with mobile payments | Pay as you cook | Same |

This table comes from public descriptions. None of these were tested here.

## What's different here

**Hardware**

- It only weighs from outside. No valve, regulator or hose is opened, unlike a gas meter.
- It works with any cylinder size or brand, and spots a swap by itself. You still enter the new empty weight.
- It's designed to keep readings through a network outage and send them later.

**Algorithm**

- It gives a range, and the range was tested: the truth fell inside 76% of the time, against a target of 80%.
- It decides *when to order*, using this kitchen's habits and this depot's delivery time.
- It was scored against a fixed 20% alert on 180 simulated cylinders: 2 ran out against 78. A fixed alert needs to go off at 50% to match that, and then 101 deliveries come more than 4 days early, against 25.

**What isn't new, so don't claim it**

- Weighing a cylinder with a load cell, HX711 and ESP32.
- Showing average days left.
- Booking a refill automatically.

**In one sentence:** existing devices tell you how much gas is left. This one works out when *this* kitchen has to order so that gas arrives in time, and shows how often that works.

## Reading list

The method wasn't copied from one paper. It joins standard pieces, and these explain them. Read the first two if you only have an evening.

1. **Hyndman and Athanasopoulos, *Forecasting: Principles and Practice*, 3rd ed.** Free online. [Chapter 5](https://otexts.com/fpp3/toolbox.html) covers prediction intervals made by replaying past errors, which is what the thousand futures are. [Chapter 8](https://otexts.com/fpp3/ses.html) covers the running average that slowly forgets.
2. **Willemain, Smart and Schwarz (2004), "A new approach to forecasting intermittent demand for service parts inventories"**, *International Journal of Forecasting* 20(3), 375 to 387. [Abstract](https://ideas.repec.org/a/eee/intfor/v20y2004i3p375-387.html). The closest relative: it replays past demand to predict what's needed during a delivery wait.
3. **Gneiting, Balabdaoui and Raftery (2007), "Probabilistic forecasts, calibration and sharpness"**, *Journal of the Royal Statistical Society B* 69(2), 243 to 268. [PDF](https://sites.stat.washington.edu/people/raftery/Research/PDF/Gneiting2007jrssb.pdf). Why "80% sure" should be right 80% of the time, and how to check.
4. **Efron (1979), "Bootstrap methods: another look at the jackknife"**, *Annals of Statistics* 7(1), 1 to 26. [Project Euclid](https://projecteuclid.org/euclid.aos/1176344552). Where drawing at random from your own data comes from.
5. **Snyder and Grose (1996)**, on prediction intervals for exponential smoothing, Monash University. [Working paper](https://ideas.repec.org/p/msh/ebswps/1996-11.html)
6. **Safety stock and reorder points.** Any operations management textbook. [NC State's tutorial](https://scm.ncsu.edu/scm-articles/article/safety-stock) is a quick start. The ordering rule is a reorder point worked out per kitchen.

For the introduction and motivation:

7. **Shupler et al. (2021)**, pay-as-you-go LPG with smart meters in Nairobi, *Applied Energy* 292, 116769. [DOI](https://doi.org/10.1016/j.apenergy.2021.116769). Real use data from 426 customers.
8. **LPG use in peri-urban Cameroon, Ghana and Kenya (2021)**, *Nature Energy*. [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC8580155)
9. **Adjei-Mantey, Takeuchi and Quartey**, on distance to a refill station in Ghana: each extra kilometre lowers LPG use by about 2%. [Summary by the authors](https://theconversation.com/lpg-versus-dirty-fuel-use-in-ghana-bring-gas-supplies-closer-to-people-and-more-of-them-will-use-it-197220)

Only the abstracts or summaries of most of these were checked while writing this. Read a paper before citing it.
