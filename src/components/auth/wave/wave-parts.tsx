"use client";

import { forwardRef, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Eye, EyeOff, type LucideIcon } from "@/components/icons";
import { Button } from "@/design-system";
import { Input } from "@/design-system";
import { cn } from "@/lib/utils";
import { otpDigits, scallopPath } from "./wave-utils";

type WaveFieldProps = Omit<ComponentProps<"input">, "placeholder"> & {
	icon: LucideIcon;
	label: string;
	trailing?: ReactNode;
	invalid?: boolean;
};

/**
 * Underlined field with a leading icon. The label sits in the field like a
 * placeholder and floats up when the field has focus or a value; a brand
 * gradient line grows under it on focus.
 */
export const WaveField = forwardRef<HTMLInputElement, WaveFieldProps>(
	({ icon: Icon, label, trailing, invalid, id, className, ...props }, ref) => {
		const fallbackId = useId();
		const inputId = id ?? fallbackId;
		return (
			<div className={cn("wave-field", className)} data-invalid={invalid ? "" : undefined}>
				<Icon className="wave-field-icon" aria-hidden="true" />
				<div className="wave-field-control">
					<Input ref={ref} id={inputId} placeholder=" " aria-invalid={invalid || undefined} className="wave-field-input" {...props} />
					<label htmlFor={inputId} className="wave-field-label">{label}</label>
					<span className="wave-field-line" aria-hidden="true" />
				</div>
				{trailing}
			</div>
		);
	},
);
WaveField.displayName = "WaveField";

/** Password field with a show/hide eye. */
export function WavePasswordField({ showLabel, hideLabel, ...props }: Omit<WaveFieldProps, "type" | "trailing"> & { showLabel: string; hideLabel: string }) {
	const [visible, setVisible] = useState(false);
	const Toggle = visible ? EyeOff : Eye;
	return (
		<WaveField
			{...props}
			type={visible ? "text" : "password"}
			trailing={
				<Button
					type="button"
					variant="round"
					size="round"
					className="wave-field-eye"
					aria-label={visible ? hideLabel : showLabel}
					aria-pressed={visible}
					onClick={() => setVisible((value) => !value)}
				>
					<Toggle className="h-4 w-4" />
				</Button>
			}
		/>
	);
}

export type OtpState = "idle" | "error" | "checking" | "success";

/**
 * Six code boxes over one real input, so paste, the keyboard's code
 * suggestion and screen readers all work on a normal field. A digit pops in
 * as it is typed; a wrong code shakes the row and turns it red.
 */
export function OtpBoxes({
	value,
	onChange,
	onComplete,
	state,
	label,
	length = 6,
	disabled,
}: {
	value: string;
	onChange: (value: string) => void;
	onComplete?: (value: string) => void;
	state: OtpState;
	label: string;
	length?: number;
	disabled?: boolean;
}) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [focused, setFocused] = useState(true);
	const digits = otpDigits(value, length);
	const active = Math.min(digits.length, length - 1);
	// After a wrong code the whole code is selected, so the next digit typed starts a new one.
	useEffect(() => {
		if (state === "error") inputRef.current?.select();
	}, [state]);
	return (
		<div className="wave-otp" data-state={state} onClick={() => inputRef.current?.focus()}>
			<Input
				ref={inputRef}
				className="wave-otp-input"
				value={digits}
				onChange={(event) => {
					const next = otpDigits(event.target.value, length);
					onChange(next);
					if (next.length === length) onComplete?.(next);
				}}
				onFocus={() => setFocused(true)}
				onBlur={() => setFocused(false)}
				inputMode="numeric"
				autoComplete="one-time-code"
				pattern="[0-9]*"
				maxLength={length}
				aria-label={label}
				aria-invalid={state === "error" || undefined}
				autoFocus
				disabled={disabled}
			/>
			<div className="wave-otp-row" aria-hidden="true">
				{Array.from({ length }, (_, index) => {
					const char = digits[index];
					const current = focused && index === active && state !== "error" && digits.length < length;
					return (
						<div key={index} className="wave-otp-box" data-filled={char ? "" : undefined} data-current={current ? "" : undefined} style={{ "--i": index } as React.CSSProperties}>
							{char ? <span key={char + index} className="wave-otp-digit">{char}</span> : current ? <span className="wave-otp-caret" /> : null}
						</div>
					);
				})}
			</div>
		</div>
	);
}

/** Six brand-coloured petals circling while a code is checked. */
export function PetalSpinner({ label }: { label: string }) {
	return (
		<div className="wave-petals" role="status" aria-label={label}>
			{Array.from({ length: 6 }, (_, index) => (
				<span key={index} className="wave-petal" style={{ "--i": index } as React.CSSProperties} />
			))}
		</div>
	);
}

const SCALLOP = scallopPath();

/** Scalloped gradient badge with a check drawn in: the "you're in" moment. */
export function SuccessBadge() {
	const gradient = useId();
	return (
		<svg className="wave-success" viewBox="0 0 100 100" aria-hidden="true">
			<defs>
				<linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
					<stop offset="0" className="wave-stop-a" />
					<stop offset="1" className="wave-stop-b" />
				</linearGradient>
			</defs>
			<path className="wave-success-blob" d={SCALLOP} fill={`url(#${gradient})`} />
			<path className="wave-success-check" d="M33 51 L45 63 L68 39" pathLength={1} />
		</svg>
	);
}

/** The MailDesign envelope, in white line on a brand gradient tile (code step header). */
export function EnvelopeTile() {
	return (
		<div className="wave-tile" aria-hidden="true">
			<svg viewBox="130 130 252 268" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="26">
				<path d="M188 262 V176 Q188 146 218 146 H294 Q324 146 324 176 V262" />
				<path d="M220 226 Q250 196 292 192" />
				<path d="M146 292 V350 Q146 382 178 382 H334 Q366 382 366 350 V262 L256 330 L164 274" />
			</svg>
		</div>
	);
}
