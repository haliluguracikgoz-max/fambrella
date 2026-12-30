# Testing from the outside

`tool/sim/` proves the 23 features the way a family would notice them: virtual phones that speak `docs/api/`, nothing else. They were written from the documents alone, without looking at the server's code. When the server behaves differently, that is reported and the test stays as it is.

## Contract questions

Sentences in `docs/` that can be read in two ways, or that no call can fulfil, are collected here with the smallest fix. Decided ones move into the contract and disappear from this list.

None open. The first 60 were settled in "Settle what the contract left open".
