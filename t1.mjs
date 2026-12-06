const b1 = await (await fetch('http://127.0.0.1:3118/api/project')).json();
console.log('初始: revision=', b1.revision, 'events=', b1.data?.[0]?.events?.length, 'error=', b1.error);
