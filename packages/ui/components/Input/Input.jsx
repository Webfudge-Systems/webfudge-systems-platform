import { useId } from "react";
import { twMerge } from "tailwind-merge";
import { AlertCircle } from "lucide-react";

export function Input({
  label,
  error,
  icon: Icon,
  type = "text",
  required = false,
  className,
  containerClassName,
  /** One quiet line of help under the field; an error takes its place. */
  hint,
  /** Something small at the right end of the field, such as the eye of `PasswordInput`. */
  trailing,
  ...props
}) {
  const auto = useId();
  const id = props.id || auto;
  return (
    <div className={twMerge("w-full", containerClassName)}>
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-ink-2 mb-1.5">
          {label}
          {required && <span className="text-rose-ink ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        {Icon && (
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Icon className="h-5 w-5 text-ink-3" />
          </div>
        )}
        <input
          type={type}
          className={twMerge(
            "block w-full rounded-ctl border border-line bg-white",
            "h-10 px-3.5 text-[13px] text-ink placeholder-ink-3 hover:border-ink-3",
            "focus:outline-none focus:ring-2 focus:ring-accent/25 focus:border-accent/60",
            "transition-colors duration-200",
            Icon && "pl-10",
            trailing && "pr-11",
            error && "border-rose-ink/40 text-rose-ink",
            className
          )}
          {...props}
          id={id}
        />
        {trailing ? (
          <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>
        ) : error && (
          <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
            <AlertCircle className="h-5 w-5 text-rose-ink" />
          </div>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-rose-ink">{error}</p>}
      {hint && !error ? <p className="mt-1 text-xs text-ink-2">{hint}</p> : null}
    </div>
  );
}

export default Input;
