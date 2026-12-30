# ADR 0002: Serve organisations that use AI before those that build it

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

The EU AI Act separates deployers, who use an AI system, from providers, who develop one and put it on the market or into service under their own name. High-risk providers have a much larger set of duties, including technical documentation, conformity assessment and post-market monitoring.

## Options

| Option | For | Against |
| --- | --- | --- |
| Deployers first | A small, coherent set of requirements; most organisations buy AI | In-house high-risk systems are not fully covered |
| Providers first | The deepest regulatory content | Too large for a first version; needs product-safety expertise |
| Both | Complete | Shallow in both |

## Decision

The first version carries 17 deployer-side requirements from the AI Act and 14 NIST AI RMF outcomes.

An organisation that builds a system for its own use can be a provider (Article 3(3)). Changing a system's purpose can also make a deployer a provider (Article 25(1)). The questionnaire asks about both, says that provider duties are not covered, and requires expert review.

## Consequences

- The product must never suggest that its list of duties is complete for a provider.
- Requirements record whom they bind, so provider content can be added without changing the model.
- This is an assumption about the market. The interviews test it.

## Revisit when

Interviews show that most target users build their own high-risk systems, or the MVP is finished.
