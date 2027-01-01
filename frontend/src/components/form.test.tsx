import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { PasswordField } from "./form";

afterEach(cleanup);

function Form() {
  const [value, setValue] = useState("");
  return (
    <>
      <PasswordField
        label="Password"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <button type="button" onClick={() => setValue("")}>
        Clear
      </button>
    </>
  );
}

it("shows a password only on request, and hides the next one", () => {
  render(<Form />);
  const field = screen.getByLabelText("Password");
  const eye = screen.getByRole("button", { name: "Show: Password" });
  expect(field).toHaveProperty("type", "password");
  expect(eye).toHaveProperty("type", "button"); // it must not send the form
  fireEvent.change(field, { target: { value: "a long phrase" } });
  fireEvent.click(eye);
  expect(field).toHaveProperty("type", "text");
  expect(field.getAttribute("spellcheck")).toBe("false");
  expect(eye.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(eye);
  expect(field).toHaveProperty("type", "password");

  // The sign-in form empties the field after a wrong password.
  fireEvent.click(eye);
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  expect(field).toHaveProperty("type", "password");
});
