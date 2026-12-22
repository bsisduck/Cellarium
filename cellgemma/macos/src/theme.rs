use super::*;
use rune::{LineCap, Shape, canvas};

/// Every surface is supplied by the same per-window palette. This keeps
/// all controls, plots, and focus/selection states in sync after a switch.
#[derive(Clone, Copy)]
pub struct Theme {
    pub dark: bool,
    pub canvas: Color,
    pub sidebar: Color,
    pub field_bg: Color,
    pub line: Color,
    pub border: Color,
    pub ink: Color,
    pub muted: Color,
    pub action: Color,
    pub on_action: Color,
    pub selected: Color,
    pub hover: Color,
    pub positive: Color,
    pub negative: Color,
    pub warning: Color,
    pub caution: Color,
    pub alert: Color,
}

#[derive(Clone, Copy)]
pub enum Mark {
    Cell,
    Drug,
    Gene,
    Offline,
    External,
    Light,
    Dark,
    Search,
    Plus,
}

impl Theme {
    pub fn new(dark: bool) -> Self {
        let c = |light: &str, night: &str| {
            rune::color::hex(if dark { night } else { light }).expect("theme color")
        };
        Self {
            dark,
            canvas: c("#ffffff", "#0c151f"),
            sidebar: c("#f4f7f9", "#111e2a"),
            field_bg: c("#ffffff", "#182838"),
            line: c("#dae3e9", "#293a49"),
            border: c("#b2c2cf", "#4a6276"),
            ink: c("#172836", "#edf4fa"),
            muted: c("#526576", "#acc0d2"),
            action: c("#006d70", "#66dfd0"),
            on_action: c("#ffffff", "#042727"),
            selected: c("#d9efed", "#143b40"),
            hover: c("#e6edf2", "#203446"),
            positive: c("#175ab4", "#82bdff"),
            negative: c("#a94327", "#ff957d"),
            warning: c("#805416", "#f1c97e"),
            caution: c("#fff6e3", "#3b3123"),
            alert: c("#ffefea", "#432b29"),
        }
    }

    pub fn label(self, value: impl Into<String>, size: f32, weight: f32) -> El {
        text(value.into())
            .font(TextStyle::new(size, weight))
            .color(self.ink)
    }

    pub fn note(self, value: impl Into<String>) -> El {
        self.label(value, 12., 400.)
            .font(TextStyle::new(12., 400.).lh(17.))
            .color(self.muted)
            .w_full()
            .wrap_anywhere()
    }

    pub fn num(self, value: impl Into<String>) -> El {
        self.label(value, 12., 500.).font_features([(*b"tnum", 1)])
    }

    pub fn direction(self, v: f64) -> Color {
        if v > 0. {
            self.positive
        } else if v < 0. {
            self.negative
        } else {
            self.muted
        }
    }

    pub fn rule(self) -> El {
        el().w_full().h(1.).fill(self.line)
    }

    pub fn glyph(self, mark: Mark, size: f32, color: Color) -> El {
        let path = match mark {
            Mark::Cell => {
                "M18.5 10a8.5 8.5 0 1 1-17 0a8.5 8.5 0 1 1 17 0 M14.8 7.5a2.8 2.8 0 1 1-5.6 0a2.8 2.8 0 1 1 5.6 0 M9 12.5a1.8 1.8 0 1 1-3.6 0a1.8 1.8 0 1 1 3.6 0 M13 14h.4 M6 7h.4"
            }
            Mark::Drug => "M3 10l7-7a4.9 4.9 0 0 1 7 7l-7 7a4.9 4.9 0 0 1-7-7z M6.5 6.5l7 7",
            Mark::Gene => {
                "M4 2C4 11 16 9 16 18 M16 2C16 11 4 9 4 18 M5 5h10 M5 15h10 M5 2h10 M5 18h10"
            }
            Mark::Offline => {
                "M4 3h12 M7 3v5l-4.3 7a1.7 1.7 0 0 0 1.5 2.5h11.6a1.7 1.7 0 0 0 1.5-2.5L13 8V3 M5 12h10"
            }
            Mark::External => "M5 15L15 5 M6 5h9v9",
            Mark::Light => {
                "M14.4 10a4.4 4.4 0 1 1-8.8 0a4.4 4.4 0 1 1 8.8 0 M10 1v2 M10 17v2 M1 10h2 M17 10h2 M3.6 3.6l1.5 1.5 M14.9 14.9l1.5 1.5 M16.4 3.6l-1.5 1.5 M5.1 14.9l-1.5 1.5"
            }
            Mark::Dark => "M17.5 12A8 8 0 0 1 8 2.5a7.8 7.8 0 1 0 9.5 9.5z",
            Mark::Search => "M14 8a6 6 0 1 1-12 0a6 6 0 1 1 12 0 M12.5 12.5l5 5",
            Mark::Plus => "M10 3v14 M3 10h14",
        };
        canvas(
            Shape::new()
                .stroke_svg(path, 1.55, LineCap::Round, color)
                .view_box(20., 20.),
        )
        .size(size, size)
    }

    pub fn control(
        self,
        key: &str,
        title: &str,
        disabled: bool,
        action: impl Fn(&mut State, &mut Tx) + 'static,
    ) -> El {
        let node = el()
            .key(key)
            .role("button")
            .label(title)
            .focusable(!disabled)
            .disabled(disabled)
            .h(40.)
            .px(12.)
            .center()
            .radius(7.)
            .hover(self.hover)
            .press(self.selected)
            .focus_ring(2., 2., self.action)
            .opacity(if disabled { 0.58 } else { 1. });
        if disabled {
            node
        } else {
            node.on_press_tx(action)
        }
    }

    pub fn button(
        self,
        key: &str,
        title: &str,
        primary: bool,
        disabled: bool,
        action: impl Fn(&mut State, &mut Tx) + 'static,
    ) -> El {
        let mut node = self.control(key, title, disabled, action);
        if primary {
            node = node
                .fill(self.action)
                .hover(self.action.mix(self.ink, 0.10))
                .press(self.action.mix(self.on_action, 0.1));
        } else {
            node = node.fill(self.field_bg).border(1., self.border);
        }
        node.child(self.label(title, 13., 600.).color(if primary {
            self.on_action
        } else {
            self.ink
        }))
    }

    pub fn tab(
        self,
        key: &str,
        title: &str,
        active: bool,
        action: impl Fn(&mut State, &mut Tx) + 'static,
    ) -> El {
        self.control(key, title, false, action)
            .description(if active { "Selected" } else { "" })
            .fill(if active {
                self.selected
            } else {
                Color::TRANSPARENT
            })
            .child(
                self.label(title, 13., if active { 620. } else { 500. })
                    .color(if active { self.action } else { self.muted }),
            )
    }

    pub fn input(
        self,
        key: &str,
        title: &str,
        value: &TextEdit,
        edit: fn(&mut State) -> &mut TextEdit,
        height: f32,
    ) -> El {
        let input = text_input(value, TextStyle::new(13., 400.).lh(18.))
            .key(key)
            .label(title)
            .w_full()
            .h(height)
            .px(10.)
            .py(9.)
            .radius(7.)
            .fill(self.field_bg)
            .border(1., self.border)
            .focus_ring(2., 1., self.action)
            .color(self.ink)
            .caret(self.action, self.action.alpha(0.26))
            .on_edit(edit);
        if height < 60. {
            input.single_line().align_y(rune::Align::Center)
        } else {
            input.wrap_anywhere().clip_rounded(7.)
        }
    }

    pub fn field(
        self,
        key: &str,
        title: &str,
        value: &TextEdit,
        edit: fn(&mut State) -> &mut TextEdit,
        height: f32,
    ) -> El {
        col()
            .gap(6.)
            .w_full()
            .child(self.label(title, 12., 600.))
            .child(self.input(key, title, value, edit, height))
    }

    pub fn warning(self, message: impl Into<String>) -> El {
        self.note(message)
            .role("status")
            .padding(10.)
            .radius(6.)
            .fill(self.caution)
            .color(self.warning)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn luminance(c: Color) -> f32 {
        0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
    }
    fn contrast(a: Color, b: Color) -> f32 {
        let (a, b) = (luminance(a), luminance(b));
        (a.max(b) + 0.05) / (a.min(b) + 0.05)
    }
    #[test]
    fn both_palettes_keep_text_legible() {
        for t in [Theme::new(false), Theme::new(true)] {
            for bg in [t.canvas, t.sidebar, t.field_bg] {
                for fg in [t.ink, t.muted, t.action, t.negative, t.positive] {
                    assert!(
                        contrast(fg, bg) >= 4.5,
                        "contrast {} with {fg:?} on {bg:?}",
                        contrast(fg, bg)
                    );
                }
            }
            for (fg, bg) in [
                (t.action, t.selected),
                (t.warning, t.caution),
                (t.negative, t.alert),
                (t.on_action, t.action),
            ] {
                assert!(
                    contrast(fg, bg) >= 4.5,
                    "contrast {} with {fg:?} on {bg:?}",
                    contrast(fg, bg)
                );
            }
        }
    }
}
