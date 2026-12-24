interface Account {
  username: string;
  password: string;
}

interface AccountInfo {
  name: string;
  email: string;
}

type Accounts = Map<Account, AccountInfo>;

function tryLogon(accounts: Ref<Accounts>, username: str, password: str) {
  console.log(`Username: ${username}`);
  console.log(`Password: ${password}`);
  console.log("Attempting logon...");

  const logon: Account = { username, password };

  const accountInfo = accounts.get(logon);
  if (accountInfo !== null) {
    console.log("Successful logon!");
    console.log(`Name: ${accountInfo.name}`);
    console.log(`Email: ${accountInfo.email}`);
  } else {
    console.log("Login failed!");
  }
}

function main() {
  const accounts: Accounts = new Map();

  const account: Account = {
    username: "j.everyman",
    password: "password123",
  };

  const accountInfo: AccountInfo = {
    name: "John Everyman",
    email: "j.everyman@email.com",
  };

  accounts.set(account, accountInfo);

  tryLogon(accounts, "j.everyman", "psasword123");

  tryLogon(accounts, "j.everyman", "password123");
}
