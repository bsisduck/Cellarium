# Independent review record

**Blank template · No validation result.** A reviewer independent of the development team should complete this record outside the repository. Use a separate record for each setting. Keep identifiers, individual observations, free-text conditions, credentials and private paths out of shared copies.

## 1. Register before examining predictions

| Decision | Reviewer’s record |
| --- | --- |
| Review ID, protocol revision, date and accountable research group | |
| Reviewers’ independence, relevant interests and funding | |
| Research question, intended population and exclusions | |
| Permitted data source, provenance and approvals | |
| Held-out split, independence checks and potential training overlap | |
| Primary endpoint, comparison to the mean baseline and direction of benefit | |
| Decision threshold, rationale and limits for an inconclusive outcome | |
| Replication unit, planned sample size, blocking and weighting | |
| Uncertainty method, subgroup plan and multiplicity handling | |
| Treatment of missing, failed, truncated and out-of-range predictions | |
| Rules for amendments, protocol deviations and access to observations | |

## 2. Freeze before unblinding

The data custodian and reviewer retain a private record of the following. Record hashes for the files themselves and the version of the review code.

- [ ] Dated protocol, split definition, manifest, controls, observations and prediction files.
- [ ] Source commit, application build, operating system, dependency inventory and evaluator version.
- [ ] Exact model sources and revisions, conversion provenance, decoder, normalization, gene panel and generation settings.
- [ ] Matching of every case across variants and the baseline, including failures and their disposition.
- [ ] Confirmation that the person producing predictions could not inspect the held-out outcomes.
- [ ] Custodian sign-off, reviewer sign-off and time of unblinding.

## 3. Record the results

Use the [offline audit](validation.md#audit-frozen-files-offline) and a separately implemented reference calculation. The audit returns descriptive point estimates. Record units, independent blocks and uncertainty explicitly. Use “unevaluated” for missing evidence and “undefined” for degenerate correlations.

| Evidence | Mean baseline | 4-bit MLX | BF16 MLX |
| --- | --- | --- | --- |
| Eligible cases and independent blocks | | | |
| Complete cases | | | |
| Failed, missing or truncated cases | | | |
| Out-of-range estimates | | | |
| Mean absolute error in normalized log1p units | | | |
| Paired reduction in error relative to baseline | Reference | | |
| Prespecified uncertainty interval and method | | | |
| Correlation of total change from control | | | |
| Undefined correlations | | | |
| Agreement with the independent implementation | | | |

Explain attrition using the original denominator, deviations, sensitivity results, material disagreements, populations outside the study and any uncertainty about leakage. A high correlation can coexist with poor agreement in magnitude.

## 4. Authorize a narrowly scoped conclusion

- **Outcome** · Unreviewed by default. Record the prespecified decision and supporting evidence.
- **Scope** · List the precise versions, cohort, setting, metrics and limitations covered by any proposed statement.
- **Review** · Record who independently reproduced the results, unresolved objections and the dated decision.
- **Publication** · Archive full findings privately. Identify which aggregate wording has explicit approval for public release.

This template and a completed research review do not confer clinical authorization. Cellarium has no established clinical indication. Follow the [upstream research restrictions](https://huggingface.co/google/cellgemma-e4b).
