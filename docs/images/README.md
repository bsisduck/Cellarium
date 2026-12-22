# Updating the visual tour

The [project README](../../README.md) and [website](../website.md) show Cellarium’s built-in fictional example. Preserve synthetic labels, units and model status. Use an isolated browser profile, named Mac scenes and a temporary capture folder. Exclude desktop chrome, personal files, open projects, notifications, session keys and file dialogs.

## Mac app

With a release build available, run from the repository root. The named scenes render offscreen with engine startup disabled. This sequence requires no model or network service.

```sh
app=cellgemma/macos/target/release/cellarium
out=$(mktemp -d)
export CELLARIUM_ENGINE=/nonexistent HF_HUB_OFFLINE=1
"$app" --scene demo --snap "$out/mac-chart.png" --size 1220x820 --scale 1 --theme dark --settle
"$app" --scene table --snap "$out/mac-table.png" --size 1220x820 --scale 1 --theme light --settle
"$app" --scene compare --snap "$out/mac-compare.png" --size 1220x820 --scale 1 --theme dark --settle
"$app" --scene workflow --snap "$out/mac-workflow.png" --size 1220x820 --scale 1 --theme dark --settle
"$app" --scene models --snap "$out/mac-models.png" --size 980x680 --scale 1 --theme light --settle
printf 'Review images in %s\n' "$out"
```

Check GENE_A in example A. Its total change is +2.100 and its residual is +1.900. The total change in B is +1.400, so A minus B is +0.700. Keep the plot labels and the fictional-data notice legible.

## Browser

Run the [browser preview](../../README.md#try-the-browser-preview) in a fresh profile. Use the default example, theme and zoom. Capture the page viewport with no browser controls.

| File | Local path | Viewport |
| --- | --- | --- |
| `browser.png` | `/` | 1392 × 954 |
| `study.png` | `/study/` with the original sample project | 1370 × 880 |
| `website.png` | `/about/` after the cell illustration renders | 1420 × 932 |

## Review and replace

Inspect every PNG before converting. From the repository root, convert each approved screenshot to WebP without metadata. For example, to replace the comparison image, run the following.

```sh
cwebp -quiet -q 92 -metadata none "$out/mac-compare.png" -o docs/images/mac-compare.webp
webpinfo docs/images/mac-compare.webp
```

Review the README at phone and desktop widths. Keep filenames, accessible descriptions and numbers consistent. The [banner](cellarium.svg) is a self-contained illustration based on the app mark. The website draws its own cell illustration. Do not copy upstream promotional artwork into this repository.

The website embeds the chart, comparison and Study images. Rebuild and check the browser output after updating them. Finish all asset changes before the final Mac packaging step.
