# Tool selection check

Use these prompts to check tool selection in your MCP client. Ask each prompt in a fresh conversation with only this MCP server connected, and compare the first Distancematrix.ai tool the agent calls with the expected tool.

| # | Prompt | Expected tool |
| --- | --- | --- |
| 1 | Which of our warehouses in Haifa, Acre and Karmiel (Israel) is closest by car to each of these delivery addresses: Herzl St 10, Haifa; Ben Ami St 5, Nahariya; HaAtzmaut St 20, Tiberias? | distance_matrix |
| 2 | How long does it take to drive from Tel Aviv to Jerusalem if I leave tomorrow at 8am local time? | travel_time |
| 3 | I have three couriers at Alexanderplatz, Potsdamer Platz and Kurfürstendamm 100 in Berlin, and four orders at Oranienstraße 10, Friedrichstraße 50, Schönhauser Allee 30 and Karl-Marx-Straße 100. Which courier should take which order to minimise driving time? | distance_matrix |
| 4 | What are the coordinates of Dizengoff 50, Tel Aviv? | geocode |
| 5 | What's the street address at 32.0853, 34.7818? | reverse_geocode |
| 6 | Is "Rothschild Blvd 22, Tel Aviv" a real address? Give me its normalized form. | geocode |
| 7 | How long is the walk from the Western Wall to the Church of the Holy Sepulchre in Jerusalem? | travel_time |
| 8 | A driver is at 40.7580,-73.9855 in Manhattan. Which of these stores can he reach fastest: 350 5th Ave, 1 Wall St, 200 Central Park West? | distance_matrix |
| 9 | What is at the point 51.5034, -0.1276? | reverse_geocode |
| 10 | Build an ETA table for deliveries from our depot at Alexanderplatz, Berlin to Potsdamer Platz, Oranienstraße 10 and Charlottenburg Palace, leaving tomorrow at 9:00. | distance_matrix |
