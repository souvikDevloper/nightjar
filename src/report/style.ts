/** The page follows the reader's light or dark setting and needs nothing from outside. */
export const STYLE = `:root {
  color-scheme: light dark;
  --page: #f3f3f8;
  --card: #ffffff;
  --ink: #1b1a2b;
  --soft: #5c5e7a;
  --line: #d8d9e6;
  --moved: #1f8376;
  --parked: #c8481f;
  --link: #3c46a8;
}
@media (prefers-color-scheme: dark) {
  :root {
    --page: #141422;
    --card: #1f2036;
    --ink: #ecebf5;
    --soft: #a9abc8;
    --line: #353759;
    --moved: #4fc3b0;
    --parked: #f0825a;
    --link: #a9b4ff;
  }
}
body {
  background: var(--page);
  color: var(--ink);
  font-family: system-ui, -apple-system, sans-serif;
  font-size: 17px;
  line-height: 1.55;
  margin: 0;
}
main {
  max-width: 960px;
  margin: auto;
  padding: 32px 20px 64px;
}
h1 {
  font-size: 34px;
  line-height: 1.15;
  font-weight: 700;
  letter-spacing: -0.02em;
  margin: 0 0 6px;
}
.when {
  color: var(--soft);
  margin: 0 0 16px;
}
h2 {
  font-size: 20px;
  font-weight: 650;
  margin: 40px 0 10px;
}
.strip {
  overflow-x: auto;
  margin: 24px 0;
}
.strip svg {
  display: block;
  width: 100%;
  min-width: 760px;
  height: auto;
}
.card h2 {
  margin-top: 0;
}
.card {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 16px 20px;
}
.card-parked {
  border-left: 5px solid var(--parked);
}
.card-clear {
  border-left: 5px solid var(--moved);
}
.filename {
  font-family: ui-monospace, monospace;
  font-size: 14px;
  overflow-wrap: anywhere;
}
.numbers {
  background: var(--line);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 1px;
  border-radius: 10px;
  overflow: hidden;
}
.number-cell {
  background: var(--card);
  padding: 12px 16px;
}
.number-label {
  font-size: 13px;
  color: var(--soft);
  margin: 0 0 4px;
}
.number-value {
  font-size: 18px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  margin: 0;
}
.table-wrap {
  overflow-x: auto;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}
th, td {
  text-align: left;
  padding: 7px 10px 7px 0;
  border-bottom: 1px solid var(--line);
}
th {
  color: var(--soft);
  font-weight: 500;
}
.number-col {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
a {
  color: var(--link);
  text-underline-offset: 4px;
}
a:hover {
  text-decoration: none;
}
.nothing {
  color: var(--soft);
}
ul {
  margin: 0;
  padding-left: 1.5em;
}
li {
  margin: 4px 0;
}
code {
  font-family: ui-monospace, monospace;
  font-size: 0.9em;
}
details {
  margin-top: 40px;
}
summary {
  font-size: 20px;
  font-weight: 650;
  cursor: pointer;
}
.timeline {
  overflow-x: auto;
}
.timeline svg {
  display: block;
  width: 100%;
  min-width: 700px;
  height: auto;
}
.hour {
  stroke: var(--line);
}
.hour-label {
  font-size: 11px;
  fill: var(--soft);
}
.name {
  font-size: 12px;
  fill: var(--ink);
}
.moved, .stripe {
  fill: var(--moved);
  background: var(--moved);
}
.stripe {
  fill: var(--parked);
}
.parked {
  fill: url(#hatch);
  stroke: var(--parked);
  background: repeating-linear-gradient(45deg, var(--parked) 0 2px, var(--card) 2px 5px);
}
.restart {
  stroke: var(--parked);
  stroke-width: 1.5;
  stroke-dasharray: 4 4;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  list-style: none;
  padding: 0;
  margin: 10px 0 0;
  font-size: 13px;
  color: var(--soft);
}
.legend i {
  display: inline-block;
  width: 12px;
  height: 12px;
  margin-right: 6px;
  border-radius: 2px;
  vertical-align: -1px;
}
.legend i.parked {
  outline: 1px solid var(--parked);
}
.legend i.restart {
  width: 0;
  border-left: 2px dashed var(--parked);
  border-radius: 0;
}
`;
