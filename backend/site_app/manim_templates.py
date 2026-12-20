"""Application-owned Manim scene templates. Model output is JSON data only."""

LESSON_SCENE_SOURCE = r'''from manim import *
import json
import os
import numpy as np


class PhysicsLessonScene(Scene):
    def construct(self):
        with open(os.environ["PHYSICS_HUB_SCENE_SPEC"], "r", encoding="utf-8") as source:
            scene = json.load(source)

        self.camera.background_color = "#081225"
        title = Text(scene["title"], font_size=30, color="#eaf2ff", weight=BOLD)
        title.scale(min(1, (config.frame_width - 1.2) / max(title.width, 0.001)))
        title.to_edge(UP, buff=0.45)
        top = VGroup(title)
        formula = None
        if scene.get("formula"):
            formula = Text(scene["formula"], font="Consolas", font_size=23, color="#78dcff")
            formula.scale(min(1, (config.frame_width - 1.6) / max(formula.width, 0.001)))
            formula.next_to(title, DOWN, buff=0.28)
            top.add(formula)

        visual = self.build_visual(scene["visual_type"])
        visual_scale = min(
            (config.frame_width * 0.72) / max(visual.width, 0.001),
            (config.frame_height * 0.43) / max(visual.height, 0.001),
        )
        visual.scale(visual_scale)
        visual.move_to(ORIGIN + DOWN * 0.05)

        description = Text(scene["description"], font_size=17, color="#c4d1e5")
        description.scale(min(1, (config.frame_width - 1.4) / max(description.width, 0.001)))
        description.to_edge(DOWN, buff=0.52)

        layout_items = [title]
        layout_names = ["title"]
        if formula:
            layout_items.append(formula)
            layout_names.append("formula")
        layout_items.extend([visual, description])
        layout_names.extend(["diagram", "caption"])
        self.verify_layout(layout_items, layout_names)

        self.play(FadeIn(title, shift=DOWN * 0.15), run_time=0.45)
        base_animation_time = 0.45
        if formula:
            self.play(FadeIn(formula), run_time=0.35)
            base_animation_time += 0.35
        self.play(FadeIn(visual, shift=UP * 0.18), run_time=1.1)
        self.play(FadeIn(description), run_time=0.35)
        base_animation_time += 1.45
        motion_time = self.animate_visual(scene["visual_type"], visual)
        self.wait(max(0.4, float(scene.get("duration_seconds", 20)) - base_animation_time - motion_time - 0.35))
        self.play(FadeOut(VGroup(top, visual, description)), run_time=0.35)

    def verify_layout(self, objects, names):
        frame_left = -config.frame_width / 2 + 0.08
        frame_right = config.frame_width / 2 - 0.08
        frame_bottom = -config.frame_height / 2 + 0.08
        frame_top = config.frame_height / 2 - 0.08
        for name, mob in zip(names, objects):
            if mob.get_left()[0] < frame_left or mob.get_right()[0] > frame_right:
                raise ValueError(f"The lesson {name} crosses a horizontal frame edge: bounds {mob.get_left()[0]:.2f} to {mob.get_right()[0]:.2f}, frame {frame_left:.2f} to {frame_right:.2f}.")
            if mob.get_bottom()[1] < frame_bottom or mob.get_top()[1] > frame_top:
                raise ValueError(f"The lesson {name} crosses a vertical frame edge: bounds {mob.get_bottom()[1]:.2f} to {mob.get_top()[1]:.2f}, frame {frame_bottom:.2f} to {frame_top:.2f}.")
        for index, first in enumerate(objects):
            for second_index, second in enumerate(objects[index + 1:], start=index + 1):
                separated = (
                    first.get_right()[0] <= second.get_left()[0] + 0.04
                    or second.get_right()[0] <= first.get_left()[0] + 0.04
                    or first.get_top()[1] <= second.get_bottom()[1] + 0.04
                    or second.get_top()[1] <= first.get_bottom()[1] + 0.04
                )
                if not separated:
                    raise ValueError(f"Lesson {names[index]} and {names[second_index]} overlap in the rendered layout.")

    def build_visual(self, kind):
        self.motion_path = None
        self.motion_actor = None
        accent = "#66d9ff"
        gold = "#ffd166"
        coral = "#ff718a"
        green = "#70e1a1"
        if kind == "force":
            ground = Line(LEFT * 2.5, RIGHT * 2.5, color="#70809b", stroke_width=5).shift(DOWN * 0.6)
            block = RoundedRectangle(width=1.15, height=0.82, corner_radius=0.12, color=accent, fill_color="#163d60", fill_opacity=1)
            block.move_to(LEFT * 0.5 + DOWN * 0.12)
            arrow = Arrow(block.get_right(), block.get_right() + RIGHT * 1.5, color=gold, buff=0.08, stroke_width=7)
            label = Text("net force", font_size=18, color=gold).next_to(arrow, UP, buff=0.1)
            self.force_block = block
            self.force_arrow = VGroup(arrow, label)
            return VGroup(ground, block, self.force_arrow)
        if kind == "projectile":
            axes = Axes(x_range=[-3.5, 3.5, 1], y_range=[-1, 2, 1], x_length=5.2, y_length=2.6, tips=False, axis_config={"color": "#53627a"})
            path = FunctionGraph(lambda x: 1.25 - 0.19 * (x + 0.8) ** 2, x_range=[-3.0, 3.0], color=accent, stroke_width=5)
            ball = Dot(path.get_start(), radius=0.11, color=gold)
            vx = Arrow(ball.get_center(), ball.get_center() + RIGHT * 0.72, color=green, buff=0.05)
            vy = Arrow(ball.get_center(), ball.get_center() + UP * 0.62, color=coral, buff=0.05)
            self.motion_path = path
            self.motion_actor = ball
            return VGroup(axes, path, ball, vx, vy)
        if kind == "wave":
            axes = Axes(x_range=[-5, 5, 1], y_range=[-1.5, 1.5, 1], x_length=6.2, y_length=2.3, tips=False, axis_config={"color": "#53627a"})
            wave = FunctionGraph(lambda x: 0.9 * np.sin(1.45 * x), x_range=[-4.4, 4.4], color=accent, stroke_width=5)
            crest = Dot(wave.point_from_proportion(0.2), color=gold, radius=0.1)
            self.motion_path = wave
            self.motion_actor = crest
            return VGroup(axes, wave, crest)
        if kind == "orbit":
            star = Circle(radius=0.37, color=gold, fill_color="#ffcc59", fill_opacity=0.95)
            orbit = Ellipse(width=4.9, height=2.1, color=accent, stroke_width=4)
            planet = Dot(color=coral, radius=0.15).move_to(orbit.point_from_proportion(0.12))
            small_orbit = Ellipse(width=3.3, height=1.35, color="#54749c", stroke_opacity=0.6)
            self.motion_path = orbit
            self.motion_actor = planet
            return VGroup(small_orbit, orbit, star, planet)
        if kind == "induction":
            coil = VGroup(*[Ellipse(width=1.6, height=0.58, color=accent, stroke_width=4).shift(RIGHT * i * 0.27) for i in range(-3, 4)])
            magnet = RoundedRectangle(width=1.3, height=0.52, corner_radius=0.1, color=coral, fill_color="#813850", fill_opacity=1).shift(LEFT * 1.8)
            n = Text("N", font_size=22, color="#fff2f4").move_to(magnet.get_left() + RIGHT * 0.28)
            s = Text("S", font_size=22, color="#fff2f4").move_to(magnet.get_right() + LEFT * 0.28)
            field = Arrow(magnet.get_right(), coil.get_left(), color=gold, buff=0.1)
            self.induction_magnet = VGroup(magnet, n, s)
            return VGroup(coil, magnet, n, s, field)
        if kind == "circuit":
            wire = Square(side_length=2.8, color=accent, stroke_width=4)
            battery = VGroup(Line(LEFT * 0.25, RIGHT * 0.25, color=gold, stroke_width=5), Line(LEFT * 0.17, RIGHT * 0.17, color=gold, stroke_width=3)).rotate(PI / 2).move_to(UP * 1.4)
            bulb = Circle(radius=0.35, color=gold, fill_color="#5b4d25", fill_opacity=0.7).move_to(DOWN * 1.4)
            filament = Text("✦", font_size=24, color=gold).move_to(bulb)
            self.circuit_bulb = bulb
            self.circuit_filament = filament
            return VGroup(wire, battery, bulb, filament)
        if kind == "atom":
            nucleus = Dot(radius=0.22, color=coral)
            paths = VGroup(*[Ellipse(width=3.2, height=1.35, color=accent, stroke_width=3).rotate(angle) for angle in (0, PI / 3, -PI / 3)])
            electrons = VGroup(*[Dot(radius=0.11, color=gold).move_to(path.point_from_proportion(0.13 + i * 0.27)) for i, path in enumerate(paths)])
            self.atom_paths = paths
            self.atom_electrons = electrons
            return VGroup(paths, nucleus, electrons)
        if kind == "quantum":
            axes = Axes(x_range=[-4, 4, 1], y_range=[0, 1.4, 0.5], x_length=5.7, y_length=2.3, tips=False, axis_config={"color": "#53627a"})
            probability = FunctionGraph(lambda x: 1.15 * np.exp(-0.36 * x * x), x_range=[-3.3, 3.3], color=gold, stroke_width=5)
            wave = FunctionGraph(lambda x: 0.48 + 0.32 * np.sin(2.4 * x) * np.exp(-0.16 * x * x), x_range=[-3.3, 3.3], color=accent, stroke_width=3)
            self.motion_path = probability
            self.motion_actor = Dot(probability.point_from_proportion(0.1), color=coral, radius=0.09)
            self.quantum_axes = axes
            self.quantum_wave = wave
            return VGroup(axes, probability, wave)
        if kind == "black_hole":
            disk = Ellipse(width=4.8, height=1.2, color=coral, stroke_width=10).rotate(-0.12)
            inner = Ellipse(width=2.2, height=0.55, color=gold, stroke_width=4).rotate(-0.12)
            hole = Circle(radius=0.72, color="#05070c", fill_color="#03050a", fill_opacity=1, stroke_width=2)
            glow = Circle(radius=0.87, color=accent, stroke_opacity=0.8, stroke_width=2)
            self.black_hole_disk = disk
            return VGroup(disk, inner, glow, hole)
        # General visual: a central idea connected to three labeled evidence nodes.
        center = Circle(radius=0.52, color=accent, fill_color="#13385b", fill_opacity=1)
        nodes = VGroup(*[Dot(radius=0.18, color=color).move_to(point) for color, point in ((gold, LEFT * 2 + UP * 0.75), (coral, RIGHT * 2 + UP * 0.75), (green, DOWN * 1.2))])
        lines = VGroup(*[Line(center.get_center(), node.get_center(), color="#66809f", stroke_width=3) for node in nodes])
        return VGroup(lines, center, nodes)

    def animate_visual(self, kind, visual):
        if kind in ("projectile", "wave", "orbit"):
            self.play(MoveAlongPath(self.motion_actor, self.motion_path), run_time=2.2, rate_func=smooth)
            return 2.2
        if kind == "quantum":
            self.add(self.motion_actor)
            self.play(MoveAlongPath(self.motion_actor, self.motion_path), run_time=2.2, rate_func=smooth)
            return 2.2
        if kind == "force":
            self.play(self.force_block.animate.shift(RIGHT * 0.3), self.force_arrow.animate.shift(RIGHT * 0.35), run_time=1.4, rate_func=smooth)
            return 1.4
        if kind == "induction":
            self.play(self.induction_magnet.animate.shift(RIGHT * 0.48), run_time=1.5, rate_func=smooth)
            return 1.5
        if kind == "circuit":
            self.play(self.circuit_bulb.animate.set_fill("#ffd166", opacity=1), self.circuit_filament.animate.set_color("#ffffff"), run_time=0.8)
            return 0.8
        if kind == "atom":
            self.play(*[
                MoveAlongPath(self.atom_electrons[index], path)
                for index, path in enumerate(self.atom_paths)
            ], run_time=2.2, rate_func=smooth)
            return 2.2
        if kind == "black_hole":
            self.play(Rotate(self.black_hole_disk, angle=0.32, about_point=ORIGIN), run_time=1.6, rate_func=smooth)
            return 1.6
        if kind == "idea":
            self.play(Indicate(visual[1], scale_factor=1.2, color="#a6eeff"), run_time=1.1)
            return 1.1
        self.play(Indicate(visual), run_time=0.8)
        return 0.8
'''
