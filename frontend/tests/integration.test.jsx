import React from "react";
import { test, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";
import App from "../src/App.jsx";

beforeEach(() => {
  sessionStorage.clear();
  window.scrollTo = vi.fn();
  window.confirm = vi.fn(() => true);
});
afterEach(() => cleanup());

const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("real API: register, login pop-ups, edit name, save, reload, complete, logout", async () => {
  const email = `ui-${Date.now()}@example.test`;
  const view = render(<App />);
  fireEvent.click(screen.getByRole("button", {name: /Start your Memory Book/}));
  await screen.findByRole("heading", {name:"Create your Memory Book"});
  await screen.findByRole("option", {name:"D.Pharm"});
  fill("Full name", "UI Student");
  fill("Email address", email);
  fill("Phone number", "9876543210");
  fill("Course", "dpharm");
  fill("Admission year", String(new Date().getFullYear()));
  fill("Password", "Academic-UI-#2026");
  fireEvent.click(screen.getByRole("button", {name:"Create account", exact:true}));
  const registration = await screen.findByRole("dialog");
  expect(within(registration).getByText("Registration successful!")).toBeTruthy();
  fireEvent.click(within(registration).getByRole("button",{name:"Continue to login"}));
  fill("Email address",email);fill("Password","Academic-UI-#2026");
  fireEvent.click(screen.getByRole("button",{name:"Sign in",exact:true}));
  const login=await screen.findByRole("dialog");
  expect(within(login).getByText("Login successful!")).toBeTruthy();
  fireEvent.click(within(login).getByRole("button",{name:"Open Memory Book"}));
  await screen.findByRole("heading",{name:"Academic dashboard"});
  await screen.findByRole("button",{name:"Edit name"});
  fireEvent.click(screen.getByRole("button",{name:"Edit name"}));
  const edit=screen.getByRole("dialog");
  fireEvent.change(within(edit).getByLabelText("Full name"),{target:{value:"Updated UI Student"}});
  fireEvent.click(within(edit).getByRole("button",{name:"Save name"}));
  const profile=await screen.findByText("Profile updated!");
  expect(profile).toBeTruthy();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Continue"}));
  expect(await screen.findByRole("heading",{name:"Updated UI Student"})).toBeTruthy();
  await screen.findByLabelText("Exam count");
  fill("Exam count","1");
  fireEvent.click(screen.getByRole("button",{name:"+ Add subject"}));
  fill("Subject name","Python Programming");
  fill("Internal 1 mark","20");
  fill("External mark","88");
  fireEvent.click(screen.getByRole("button",{name:"+ Add attempt"}));
  fill("Attempt 1 status","PASSED");
  fireEvent.click(screen.getByRole("button",{name:"Save draft"}));
  expect(await screen.findByText("Marks saved successfully!")).toBeTruthy();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Continue"}));
  view.unmount();
  render(<App />);
  await screen.findByDisplayValue("Python Programming");
  expect(screen.getByLabelText("External mark").value).toBe("88");
  fireEvent.click(screen.getByRole("button",{name:"Complete semester"}));
  expect(await screen.findByText("Semester completed!")).toBeTruthy();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Continue"}));
  await waitFor(()=>expect(screen.getByText("Completed",{exact:true})).toBeTruthy());
  // Complete the other three semesters from the UI.
  for (let n = 2; n <= 4; n += 1) {
    fireEvent.click(screen.getByRole("button",{name:new RegExp(`Semester ${n}`)}));
    await screen.findByRole("heading",{name:`Semester ${n} records`});
    await screen.findByLabelText("Exam count");
    fireEvent.click(screen.getByRole("button",{name:"+ Add subject"}));
    fill("Subject name","Course subject "+n);
    fill("External mark","90");
    fireEvent.click(screen.getByRole("button",{name:"Complete semester"}));
    await screen.findByText("Semester completed!");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Continue"}));
  }
  const finish=screen.getByRole("button",{name:"Complete course"});
  expect(finish.disabled).toBe(false);
  fireEvent.click(finish);
  const confirmation=screen.getByRole("dialog");
  fireEvent.click(within(confirmation).getByRole("button",{name:"Confirm completion"}));
  expect(await screen.findByText("Congratulations!")).toBeTruthy();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Continue"}));
  expect(await screen.findByText("Final editing period")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Sign out"}));
  await screen.findByRole("heading",{name:"Welcome back"});
  expect(sessionStorage.getItem("mm_access")).toBeNull();
}, 45000);

test("invalid login displays an error pop-up", async () => {
  render(<App/>);
  fireEvent.click(screen.getAllByRole("button",{name:"Sign in",exact:true})[0]);
  fill("Email address","unknown@example.test");fill("Password","wrong-password");
  fireEvent.click(screen.getByRole("button",{name:"Sign in",exact:true}));
  const dialog=await screen.findByRole("dialog");
  expect(within(dialog).getByText("Unable to sign in")).toBeTruthy();
});
